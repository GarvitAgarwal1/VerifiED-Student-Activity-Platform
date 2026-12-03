from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.core.deps import require_roles
from app.db.session import get_db
from app.models.activity import Activity
from app.models.department import Department
from app.models.event import Event
from app.models.user import User, UserRole
from app.schemas.department import (
    DepartmentCreate,
    DepartmentListResponse,
    DepartmentResponse,
    DepartmentUpdate,
)
from app.services.audit_service import log as audit_log

router = APIRouter()


def _department_counts(db: Session) -> tuple[dict[int, tuple[int, int]], dict[int, int]]:
    user_rows = (
        db.query(
            User.department_id,
            func.sum(case((User.role == UserRole.student, 1), else_=0)).label("student_count"),
            func.sum(case((User.role == UserRole.faculty, 1), else_=0)).label("faculty_count"),
        )
        .filter(User.department_id.isnot(None))
        .group_by(User.department_id)
        .all()
    )
    user_map = {
        row.department_id: (int(row.student_count or 0), int(row.faculty_count or 0))
        for row in user_rows
    }

    act_rows = (
        db.query(User.department_id, func.count(Activity.id).label("activity_count"))
        .join(User, Activity.student_id == User.id)
        .filter(User.department_id.isnot(None))
        .group_by(User.department_id)
        .all()
    )
    act_map = {row.department_id: int(row.activity_count or 0) for row in act_rows}
    return user_map, act_map


def _serialize_dept(dept: Department, user_map: dict, act_map: dict) -> dict:
    stu_cnt, fac_cnt = user_map.get(dept.id, (0, 0))
    return {
        "id": dept.id,
        "name": dept.name,
        "code": dept.code,
        "student_count": stu_cnt,
        "faculty_count": fac_cnt,
        "activity_count": act_map.get(dept.id, 0),
    }


@router.get("", response_model=DepartmentListResponse)
def list_departments(db: Session = Depends(get_db)):
    """List all departments ordered by ID with student, faculty, and activity counts."""
    depts = db.query(Department).order_by(Department.id.asc()).all()
    user_map, act_map = _department_counts(db)
    items = [_serialize_dept(d, user_map, act_map) for d in depts]
    return {"items": items, "total": len(items)}


@router.post("", response_model=DepartmentResponse)
def create_department(
    dept_in: DepartmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """Create a new department (admin only)."""
    clean_name = dept_in.name.strip()
    clean_code = dept_in.code.strip().upper()

    if db.query(Department).filter(func.lower(Department.name) == clean_name.lower()).first():
        raise HTTPException(status_code=400, detail="Department with this name already exists")
    if db.query(Department).filter(func.lower(Department.code) == clean_code.lower()).first():
        raise HTTPException(status_code=400, detail="Department with this code already exists")

    db_dept = Department(name=clean_name, code=clean_code)
    db.add(db_dept)
    db.commit()
    db.refresh(db_dept)

    audit_log(
        db,
        actor_id=current_user.id,
        action="DEPARTMENT_CREATED",
        entity_type="DEPARTMENT",
        entity_id=db_dept.id,
        details={"name": db_dept.name, "code": db_dept.code},
    )
    return _serialize_dept(db_dept, {}, {})


@router.patch("/{department_id}", response_model=DepartmentResponse)
def update_department(
    department_id: int,
    dept_in: DepartmentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """Update a department's name or code (admin only)."""
    dept = db.query(Department).filter(Department.id == department_id).first()
    if not dept:
        raise HTTPException(status_code=404, detail="Department not found")

    if dept_in.name is not None:
        clean_name = dept_in.name.strip()
        dup_name = (
            db.query(Department)
            .filter(func.lower(Department.name) == clean_name.lower(), Department.id != department_id)
            .first()
        )
        if dup_name:
            raise HTTPException(status_code=400, detail="Department with this name already exists")
        dept.name = clean_name

    if dept_in.code is not None:
        clean_code = dept_in.code.strip().upper()
        dup_code = (
            db.query(Department)
            .filter(func.lower(Department.code) == clean_code.lower(), Department.id != department_id)
            .first()
        )
        if dup_code:
            raise HTTPException(status_code=400, detail="Department with this code already exists")
        dept.code = clean_code

    db.commit()
    db.refresh(dept)

    audit_log(
        db,
        actor_id=current_user.id,
        action="DEPARTMENT_UPDATED",
        entity_type="DEPARTMENT",
        entity_id=dept.id,
        details={"name": dept.name, "code": dept.code},
    )
    user_map, act_map = _department_counts(db)
    return _serialize_dept(dept, user_map, act_map)


@router.delete("/{department_id}")
def delete_department(
    department_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """Delete an empty department (admin only). Blocked with 409 if users or events reference it."""
    dept = db.query(Department).filter(Department.id == department_id).first()
    if not dept:
        raise HTTPException(status_code=404, detail="Department not found")

    has_users = db.query(User.id).filter(User.department_id == department_id).first()
    has_events = db.query(Event.id).filter(Event.department_id == department_id).first()
    if has_users or has_events:
        raise HTTPException(
            status_code=409,
            detail="Cannot delete department with assigned users or events",
        )

    dept_name = dept.name
    dept_code = dept.code
    db.delete(dept)
    db.commit()

    audit_log(
        db,
        actor_id=current_user.id,
        action="DEPARTMENT_DELETED",
        entity_type="DEPARTMENT",
        entity_id=department_id,
        details={"name": dept_name, "code": dept_code},
    )
    return {"message": "Department deleted"}
