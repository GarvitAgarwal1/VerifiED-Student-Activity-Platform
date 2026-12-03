import csv
import io
import secrets
from typing import List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.deps import require_roles
from app.core.security import hash_password
from app.db.session import get_db
from app.models.department import Department
from app.models.event import Event
from app.models.user import User, UserRole
from app.models.verification import Verification
from app.schemas.user import (
    UserCreate,
    UserImportResponse,
    UserListResponse,
    UserResponse,
    UserUpdate,
    _validate_password_policy,
)
from app.services.audit_service import log as audit_log

router = APIRouter()
_email_adapter = TypeAdapter(EmailStr)


def _normalize_enrollment(val: Optional[str]) -> Optional[str]:
    if val is None:
        return None
    cleaned = val.strip()
    return cleaned if cleaned else None


@router.get("", response_model=UserListResponse)
def list_users(
    role: Optional[str] = None,
    department_id: Optional[int] = None,
    is_active: Optional[bool] = None,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """List users with department eager-loading and filters (admin only)."""
    query = db.query(User).options(joinedload(User.department))
    if role:
        query = query.filter(User.role == role)
    if department_id is not None:
        query = query.filter(User.department_id == department_id)
    if is_active is not None:
        query = query.filter(User.is_active == is_active)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                User.full_name.ilike(term),
                User.email.ilike(term),
                User.enrollment_no.ilike(term),
            )
        )

    total = query.count()
    items = query.order_by(User.id.asc()).offset((page - 1) * page_size).limit(page_size).all()

    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.post("", response_model=UserResponse)
def create_user(
    user_in: UserCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """Create a new user (admin only). Preserves 200 status code."""
    clean_email = str(user_in.email).strip().lower()
    if db.query(User).filter(User.email == clean_email).first():
        raise HTTPException(status_code=400, detail="Email already registered")

    clean_enrollment = _normalize_enrollment(user_in.enrollment_no)
    if clean_enrollment and db.query(User).filter(User.enrollment_no == clean_enrollment).first():
        raise HTTPException(status_code=400, detail="Enrollment number already registered")

    if user_in.department_id is not None:
        dept = db.query(Department).filter(Department.id == user_in.department_id).first()
        if not dept:
            raise HTTPException(status_code=400, detail="Invalid department_id")

    db_user = User(
        full_name=user_in.full_name.strip(),
        email=clean_email,
        password_hash=hash_password(user_in.password),
        role=user_in.role,
        department_id=user_in.department_id,
        enrollment_no=clean_enrollment,
        year=user_in.year,
        is_active=True,
    )
    db.add(db_user)
    db.commit()
    db_user = (
        db.query(User)
        .options(joinedload(User.department))
        .filter(User.id == db_user.id)
        .first()
    )

    audit_log(
        db,
        actor_id=current_user.id,
        action="USER_CREATED",
        entity_type="USER",
        entity_id=db_user.id,
        details={"email": db_user.email, "role": db_user.role.value},
    )
    return db_user


@router.post("/import", response_model=UserImportResponse)
async def import_users_csv(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """Bulk import users from an RFC-4180 CSV file (admin only)."""
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="CSV file is empty")
    if len(raw_bytes) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="CSV file exceeds 5MB limit")

    try:
        text_content = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="CSV file must be UTF-8 encoded")

    reader = csv.DictReader(io.StringIO(text_content))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV header row is missing")

    normalized_fields = {f.strip().lower() for f in reader.fieldnames if f}
    if "email" not in normalized_fields or "full_name" not in normalized_fields:
        raise HTTPException(
            status_code=400,
            detail="CSV must include 'email' and 'full_name' columns",
        )

    departments = db.query(Department).all()
    dept_by_code = {d.code.strip().upper(): d.id for d in departments}
    dept_by_name = {d.name.strip().lower(): d.id for d in departments}
    dept_ids = {d.id for d in departments}

    existing_emails = {e.lower() for (e,) in db.query(User.email).all() if e}
    existing_enrollments = {
        enr for (enr,) in db.query(User.enrollment_no).filter(User.enrollment_no.isnot(None)).all() if enr
    }

    created = 0
    skipped = 0
    total_rows = 0
    errors = []
    created_ids: List[int] = []

    for row_num, raw_row in enumerate(reader, start=2):
        total_rows += 1
        row = {
            (k.strip().lower() if k else ""): (
                v
                if (k and k.strip().lower() == "password" and isinstance(v, str))
                else (v.strip() if isinstance(v, str) else "")
            )
            for k, v in raw_row.items()
        }
        email_raw = row.get("email", "")
        full_name = row.get("full_name", "")

        try:
            validated_email = str(_email_adapter.validate_python(email_raw)).lower()
        except ValidationError:
            skipped += 1
            errors.append({"row": row_num, "email": email_raw or None, "error": "Invalid email address"})
            continue

        if len(full_name) < 2:
            skipped += 1
            errors.append({"row": row_num, "email": validated_email, "error": "full_name must be at least 2 characters"})
            continue

        if validated_email in existing_emails:
            skipped += 1
            errors.append({"row": row_num, "email": validated_email, "error": "Duplicate email"})
            continue

        role_val = (row.get("role") or "student").lower()
        if role_val not in ("student", "faculty", "admin"):
            skipped += 1
            errors.append({"row": row_num, "email": validated_email, "error": f"Invalid role '{role_val}'"})
            continue

        dept_id: Optional[int] = None
        dept_code = row.get("department_code", "").upper()
        dept_id_raw = row.get("department_id", "")
        dept_name_raw = row.get("department", "").lower()

        if dept_code:
            if dept_code not in dept_by_code:
                skipped += 1
                errors.append({"row": row_num, "email": validated_email, "error": f"Unknown department_code '{dept_code}'"})
                continue
            dept_id = dept_by_code[dept_code]
        elif dept_id_raw:
            try:
                candidate_dept_id = int(dept_id_raw)
            except ValueError:
                skipped += 1
                errors.append({"row": row_num, "email": validated_email, "error": f"Invalid department_id '{dept_id_raw}'"})
                continue
            if candidate_dept_id not in dept_ids:
                skipped += 1
                errors.append({"row": row_num, "email": validated_email, "error": f"Unknown department_id '{candidate_dept_id}'"})
                continue
            dept_id = candidate_dept_id
        elif dept_name_raw:
            if dept_name_raw not in dept_by_name:
                skipped += 1
                errors.append({"row": row_num, "email": validated_email, "error": f"Unknown department '{dept_name_raw}'"})
                continue
            dept_id = dept_by_name[dept_name_raw]

        enrollment_no = _normalize_enrollment(row.get("enrollment_no"))
        if enrollment_no and enrollment_no in existing_enrollments:
            skipped += 1
            errors.append({"row": row_num, "email": validated_email, "error": f"Duplicate enrollment_no '{enrollment_no}'"})
            continue

        year_val: Optional[int] = None
        year_raw = row.get("year", "")
        if year_raw:
            try:
                year_val = int(year_raw)
                if year_val < 1 or year_val > 6:
                    raise ValueError
            except ValueError:
                skipped += 1
                errors.append({"row": row_num, "email": validated_email, "error": f"Invalid year '{year_raw}' (must be 1-6)"})
                continue

        pw_raw = row.get("password", "")
        if pw_raw != "":
            try:
                _validate_password_policy(pw_raw)
            except ValueError as exc:
                skipped += 1
                errors.append({"row": row_num, "email": validated_email, "error": str(exc)})
                continue
            if len(pw_raw) < 8:
                skipped += 1
                errors.append({"row": row_num, "email": validated_email, "error": "Password must be at least 8 characters"})
                continue
            pw_to_hash = pw_raw
        else:
            pw_to_hash = secrets.token_urlsafe(12)

        new_user = User(
            full_name=full_name,
            email=validated_email,
            password_hash=hash_password(pw_to_hash),
            role=UserRole(role_val),
            department_id=dept_id,
            enrollment_no=enrollment_no,
            year=year_val,
            is_active=True,
        )
        db.add(new_user)
        db.flush()

        existing_emails.add(validated_email)
        if enrollment_no:
            existing_enrollments.add(enrollment_no)
        created += 1
        created_ids.append(new_user.id)

    db.commit()

    audit_log(
        db,
        actor_id=current_user.id,
        action="USERS_IMPORTED",
        entity_type="USER",
        details={"created": created, "skipped": skipped, "total_rows": total_rows},
    )

    return {
        "created": created,
        "skipped": skipped,
        "total_rows": total_rows,
        "errors": errors,
        "created_ids": created_ids,
    }


@router.patch("/{user_id}", response_model=UserResponse)
def update_user(
    user_id: int,
    user_in: UserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """Update user details, role, activation status, or reset password (admin only)."""
    user = db.query(User).options(joinedload(User.department)).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if user_id == current_user.id:
        if user_in.is_active is False:
            raise HTTPException(status_code=400, detail="Admin cannot deactivate their own account")
        if user_in.role is not None and user_in.role != "admin":
            raise HTTPException(status_code=400, detail="Admin cannot demote their own role")

    if user_in.email is not None:
        clean_email = str(user_in.email).strip().lower()
        dup = db.query(User).filter(User.email == clean_email, User.id != user_id).first()
        if dup:
            raise HTTPException(status_code=400, detail="Email already registered")
        user.email = clean_email

    if "enrollment_no" in user_in.model_fields_set:
        clean_enrollment = _normalize_enrollment(user_in.enrollment_no)
        if clean_enrollment:
            dup_enr = (
                db.query(User)
                .filter(User.enrollment_no == clean_enrollment, User.id != user_id)
                .first()
            )
            if dup_enr:
                raise HTTPException(status_code=400, detail="Enrollment number already registered")
        user.enrollment_no = clean_enrollment

    if "department_id" in user_in.model_fields_set:
        if user_in.department_id is not None:
            dept = db.query(Department).filter(Department.id == user_in.department_id).first()
            if not dept:
                raise HTTPException(status_code=400, detail="Invalid department_id")
        user.department_id = user_in.department_id

    if user_in.full_name is not None:
        user.full_name = user_in.full_name.strip()
    if user_in.role is not None:
        user.role = UserRole(user_in.role)
    if "year" in user_in.model_fields_set:
        user.year = user_in.year
    if user_in.is_active is not None:
        user.is_active = user_in.is_active
    if user_in.password is not None:
        user.password_hash = hash_password(user_in.password)

    db.commit()
    user = db.query(User).options(joinedload(User.department)).filter(User.id == user_id).first()

    audit_log(
        db,
        actor_id=current_user.id,
        action="USER_UPDATED",
        entity_type="USER",
        entity_id=user.id,
        details={"email": user.email, "role": user.role.value, "is_active": user.is_active},
    )
    return user


@router.delete("/{user_id}")
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """Delete a user with self-delete and FK RESTRICT reference guards (admin only)."""
    if user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Admin cannot delete their own account")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    has_verifications = db.query(Verification.id).filter(Verification.verifier_id == user_id).first()
    has_events = db.query(Event.id).filter(Event.organizer_id == user_id).first()
    if has_verifications or has_events:
        raise HTTPException(
            status_code=409,
            detail="Cannot delete user with existing verification or event records; deactivate instead",
        )

    email = user.email
    try:
        db.delete(user)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Cannot delete user referenced by existing platform records; deactivate instead",
        )

    audit_log(
        db,
        actor_id=current_user.id,
        action="USER_DELETED",
        entity_type="USER",
        entity_id=user_id,
        details={"email": email},
    )
    return {"message": "User deleted"}
