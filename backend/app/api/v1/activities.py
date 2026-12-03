import json
from datetime import date, datetime
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from sqlalchemy import case, func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.celery_app import is_celery_broker_available
from app.core.config import settings
from app.core.deps import get_current_active_user, require_roles
from app.db.session import get_db
from app.models.activity import Activity, ActivityCategory, ActivityLevel, ActivitySource, ActivityStatus
from app.models.anomaly_flag import AnomalyFlag
from app.models.ocr_result import OCRResult, OCRStatus
from app.models.user import User, UserRole
from app.models.verification import Verification
from app.schemas.activity import (
    ActivityListResponse,
    ActivityResponse,
    ActivitySummaryResponse,
    ActivityUpdate,
)
from app.services.anomaly_service import (
    OCR_RULE_CODES,
    has_medium_or_high_flags,
    run_fast_anomaly_checks,
)
from app.services.audit_service import log as audit_log
from app.services.file_service import save_upload, validate_file
from app.tasks.background_tasks import (
    bump_ocr_generation,
    get_activity_ocr_lock,
    process_activity_proof,
)

router = APIRouter()


def _activity_query(db: Session):
    """Build eager-loaded Activity query that bypasses stale identity-map state."""
    return (
        db.query(Activity)
        .options(
            joinedload(Activity.student).joinedload(User.department),
            joinedload(Activity.ocr_result),
            selectinload(Activity.anomaly_flags),
            selectinload(Activity.verifications).joinedload(Verification.verifier),
        )
        .execution_options(populate_existing=True)
    )


def _attach_computed_fields(activity: Activity) -> Activity:
    """Attach computed display and OCR summary fields for ActivityResponse."""
    activity.student_name = activity.student.full_name if activity.student else None
    activity.department_name = activity.student.department_name if activity.student else None
    if activity.ocr_result is not None:
        activity.ocr_status = activity.ocr_result.status.value
        activity.ocr_confidence = activity.ocr_result.overall_confidence
    else:
        activity.ocr_status = OCRStatus.pending.value
        activity.ocr_confidence = None
    return activity


def _parse_enum(enum_cls, raw_val: str, field_name: str):
    try:
        return enum_cls(raw_val)
    except ValueError:
        valid = ", ".join(e.value for e in enum_cls)
        raise HTTPException(
            status_code=422,
            detail=f"Invalid {field_name} '{raw_val}'. Allowed: {valid}",
        )


def _enqueue_ocr_background(
    background_tasks: BackgroundTasks,
    activity_id: int,
    expected_gen: Optional[int] = None,
) -> None:
    if is_celery_broker_available():
        try:
            process_activity_proof.delay(activity_id)
            return
        except Exception:
            pass
    background_tasks.add_task(process_activity_proof, activity_id, expected_gen=expected_gen)


def _safe_delete_unshared_proof(db: Session, proof_file_path: Optional[str], exclude_activity_id: int) -> None:
    if not proof_file_path:
        return
    in_use = (
        db.query(Activity.id)
        .filter(Activity.proof_file_path == proof_file_path, Activity.id != exclude_activity_id)
        .first()
    )
    if in_use:
        return
    upload_root = Path(settings.UPLOAD_DIR).resolve()
    target = (upload_root / proof_file_path).resolve()
    if target.is_relative_to(upload_root) and target.is_file():
        try:
            target.unlink()
        except OSError:
            pass


@router.post("", response_model=ActivityResponse, status_code=status.HTTP_201_CREATED)
async def submit_activity(
    background_tasks: BackgroundTasks,
    title: str = Form(...),
    category: str = Form(...),
    level: str = Form(...),
    activity_date: date = Form(...),
    organizer: str = Form(...),
    description: Optional[str] = Form(None),
    position_or_result: Optional[str] = Form(None),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
):
    """Submit a new activity with proof file and queue background OCR processing."""
    parsed_category = _parse_enum(ActivityCategory, category, "category")
    parsed_level = _parse_enum(ActivityLevel, level, "level")
    if len(title.strip()) < 2 or len(organizer.strip()) < 2:
        raise HTTPException(status_code=422, detail="Title and organizer must be at least 2 characters")

    validate_file(file)
    file_info = await save_upload(file)

    activity = Activity(
        student_id=current_user.id,
        title=title.strip(),
        category=parsed_category,
        level=parsed_level,
        activity_date=activity_date,
        organizer=organizer.strip(),
        description=description,
        position_or_result=position_or_result,
        proof_file_path=file_info["file_path"],
        proof_file_hash=file_info["file_hash"],
        proof_mime_type=file_info["mime_type"],
        status=ActivityStatus.PENDING,
        source=ActivitySource.manual,
    )
    db.add(activity)
    db.flush()

    ocr_result = OCRResult(
        activity_id=activity.id,
        status=OCRStatus.pending,
        mismatch_flags=[],
    )
    db.add(ocr_result)
    db.flush()

    run_fast_anomaly_checks(db, activity.id, commit=False)
    if has_medium_or_high_flags(db, activity.id):
        activity.status = ActivityStatus.FLAGGED
    db.commit()

    audit_log(
        db,
        actor_id=current_user.id,
        action="ACTIVITY_SUBMITTED",
        entity_type="ACTIVITY",
        entity_id=activity.id,
    )

    gen = bump_ocr_generation(activity.id)
    _enqueue_ocr_background(background_tasks, activity.id, expected_gen=gen)

    loaded = _activity_query(db).filter(Activity.id == activity.id).first()
    return _attach_computed_fields(loaded)


@router.get("", response_model=ActivityListResponse)
def list_all_activities_admin(
    status: Optional[str] = None,
    category: Optional[str] = None,
    level: Optional[str] = None,
    department_id: Optional[int] = None,
    student_id: Optional[int] = None,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """Admin oversight listing across all platform activities with filters."""
    count_query = db.query(Activity).join(User, Activity.student_id == User.id)
    data_query = _activity_query(db).join(User, Activity.student_id == User.id)

    if status:
        parsed_status = _parse_enum(ActivityStatus, status, "status")
        count_query = count_query.filter(Activity.status == parsed_status)
        data_query = data_query.filter(Activity.status == parsed_status)
    if category:
        parsed_cat = _parse_enum(ActivityCategory, category, "category")
        count_query = count_query.filter(Activity.category == parsed_cat)
        data_query = data_query.filter(Activity.category == parsed_cat)
    if level:
        parsed_lvl = _parse_enum(ActivityLevel, level, "level")
        count_query = count_query.filter(Activity.level == parsed_lvl)
        data_query = data_query.filter(Activity.level == parsed_lvl)
    if department_id is not None:
        count_query = count_query.filter(User.department_id == department_id)
        data_query = data_query.filter(User.department_id == department_id)
    if student_id is not None:
        count_query = count_query.filter(Activity.student_id == student_id)
        data_query = data_query.filter(Activity.student_id == student_id)
    if search and search.strip():
        term = f"%{search.strip()}%"
        cond = or_(
            Activity.title.ilike(term),
            Activity.organizer.ilike(term),
            User.full_name.ilike(term),
            User.enrollment_no.ilike(term),
        )
        count_query = count_query.filter(cond)
        data_query = data_query.filter(cond)

    total = count_query.count()
    items = (
        data_query.order_by(Activity.created_at.desc(), Activity.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    for item in items:
        _attach_computed_fields(item)

    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/mine", response_model=ActivityListResponse)
def get_my_activities(
    status: Optional[str] = None,
    category: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
):
    """List student's own activities."""
    count_query = db.query(Activity).filter(Activity.student_id == current_user.id)
    data_query = _activity_query(db).filter(Activity.student_id == current_user.id)
    if status:
        count_query = count_query.filter(Activity.status == status)
        data_query = data_query.filter(Activity.status == status)
    if category:
        count_query = count_query.filter(Activity.category == category)
        data_query = data_query.filter(Activity.category == category)

    total = count_query.count()
    items = (
        data_query.order_by(Activity.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    for item in items:
        _attach_computed_fields(item)

    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/summary", response_model=ActivitySummaryResponse)
def get_my_activity_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
):
    """Return student's points breakdown, status counts, target progress, and department rank."""
    activities = db.query(Activity).filter(Activity.student_id == current_user.id).all()

    counts_by_status = {s.value: 0 for s in ActivityStatus}
    points_by_category = {}
    counts_by_category = {}
    counts_by_level = {}
    total_points = 0

    for act in activities:
        st_val = act.status.value
        counts_by_status[st_val] = counts_by_status.get(st_val, 0) + 1
        cat_val = act.category.value
        counts_by_category[cat_val] = counts_by_category.get(cat_val, 0) + 1
        lvl_val = act.level.value
        counts_by_level[lvl_val] = counts_by_level.get(lvl_val, 0) + 1

        if act.status == ActivityStatus.APPROVED:
            pts = int(act.points_awarded or 0)
            total_points += pts
            points_by_category[cat_val] = points_by_category.get(cat_val, 0) + pts

    target_points = 100
    progress_percent = round(min(100.0, (total_points / target_points) * 100.0), 1)

    # Department rank among active students in the same department
    dept_students_q = db.query(User.id).filter(User.role == UserRole.student)
    if current_user.department_id is not None:
        dept_students_q = dept_students_q.filter(User.department_id == current_user.department_id)
    dept_student_ids = [uid for (uid,) in dept_students_q.all()]
    department_students_count = len(dept_student_ids)

    department_rank: Optional[int] = None
    if dept_student_ids:
        pts_rows = (
            db.query(
                User.id,
                func.coalesce(
                    func.sum(
                        case(
                            (Activity.status == ActivityStatus.APPROVED, func.coalesce(Activity.points_awarded, 0)),
                            else_=0,
                        )
                    ),
                    0,
                ).label("pts"),
            )
            .outerjoin(Activity, Activity.student_id == User.id)
            .filter(User.id.in_(dept_student_ids))
            .group_by(User.id)
            .all()
        )
        higher_count = sum(1 for row in pts_rows if int(row.pts or 0) > total_points)
        department_rank = 1 + higher_count

    return {
        "total_points": total_points,
        "total_approved_points": total_points,
        "target_points": target_points,
        "progress_percent": progress_percent,
        "total_activities": len(activities),
        "department_rank": department_rank,
        "department_students_count": department_students_count,
        "counts_by_status": counts_by_status,
        "points_by_category": points_by_category,
        "counts_by_category": counts_by_category,
        "counts_by_level": counts_by_level,
    }


@router.get("/{activity_id}", response_model=ActivityResponse)
def get_activity(
    activity_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Get single activity details."""
    activity = _activity_query(db).filter(Activity.id == activity_id).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Activity not found")

    if current_user.role.value == "student" and activity.student_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to view this activity")

    return _attach_computed_fields(activity)


@router.patch("/{activity_id}", response_model=ActivityResponse)
def update_activity(
    activity_id: int,
    activity_in: ActivityUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
):
    """Allow student owner to edit a PENDING or FLAGGED activity."""
    with get_activity_ocr_lock(activity_id):
        db.expire_all()
        activity = db.query(Activity).filter(Activity.id == activity_id).first()
        if not activity:
            raise HTTPException(status_code=404, detail="Activity not found")
        if activity.student_id != current_user.id:
            raise HTTPException(status_code=403, detail="Not authorized to edit this activity")
        if activity.status not in (ActivityStatus.PENDING, ActivityStatus.FLAGGED):
            raise HTTPException(
                status_code=400,
                detail=f"Cannot edit activity in {activity.status.value} status",
            )

        if activity_in.title is not None:
            activity.title = activity_in.title.strip()
        if activity_in.category is not None:
            activity.category = activity_in.category
        if activity_in.level is not None:
            activity.level = activity_in.level
        if activity_in.activity_date is not None:
            activity.activity_date = activity_in.activity_date
        if activity_in.organizer is not None:
            activity.organizer = activity_in.organizer.strip()
        if "description" in activity_in.model_fields_set:
            activity.description = activity_in.description
        if "position_or_result" in activity_in.model_fields_set:
            activity.position_or_result = activity_in.position_or_result

        db.flush()

        run_fast_anomaly_checks(db, activity.id, commit=False)
        activity.status = (
            ActivityStatus.FLAGGED if has_medium_or_high_flags(db, activity.id) else ActivityStatus.PENDING
        )
        db.commit()

        audit_log(
            db,
            actor_id=current_user.id,
            action="ACTIVITY_UPDATED",
            entity_type="ACTIVITY",
            entity_id=activity.id,
        )

        loaded = _activity_query(db).filter(Activity.id == activity.id).first()
        return _attach_computed_fields(loaded)


@router.post("/{activity_id}/resubmit", response_model=ActivityResponse)
async def resubmit_activity(
    activity_id: int,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
):
    """Appeal/resubmit a REJECTED or FLAGGED activity with optional replacement proof file and edits."""
    activity = db.query(Activity).filter(Activity.id == activity_id).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Activity not found")
    if activity.student_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to resubmit this activity")
    if activity.status not in (ActivityStatus.REJECTED, ActivityStatus.FLAGGED):
        raise HTTPException(
            status_code=400,
            detail=f"Only REJECTED or FLAGGED activities can be resubmitted (current: {activity.status.value})",
        )

    fields: dict = {}
    uploaded_file: Optional[UploadFile] = None
    content_type = (request.headers.get("content-type") or "").lower()

    if "multipart/form-data" in content_type:
        form = await request.form()
        for key, val in form.multi_items():
            if hasattr(val, "filename") and getattr(val, "filename", None):
                uploaded_file = val
            elif isinstance(val, str):
                fields[key] = val
    elif "application/json" in content_type:
        raw_body = await request.body()
        if raw_body.strip():
            try:
                parsed = json.loads(raw_body)
                if isinstance(parsed, dict):
                    fields = parsed
            except json.JSONDecodeError:
                raise HTTPException(status_code=400, detail="Invalid JSON payload")

    updates: dict = {}
    if "title" in fields and fields["title"] is not None:
        title_val = str(fields["title"]).strip()
        if len(title_val) < 2:
            raise HTTPException(status_code=422, detail="Title must be at least 2 characters")
        updates["title"] = title_val
    if "organizer" in fields and fields["organizer"] is not None:
        org_val = str(fields["organizer"]).strip()
        if len(org_val) < 2:
            raise HTTPException(status_code=422, detail="Organizer must be at least 2 characters")
        updates["organizer"] = org_val
    if "category" in fields and fields["category"] is not None:
        updates["category"] = _parse_enum(ActivityCategory, str(fields["category"]), "category")
    if "level" in fields and fields["level"] is not None:
        updates["level"] = _parse_enum(ActivityLevel, str(fields["level"]), "level")
    if "activity_date" in fields and fields["activity_date"]:
        try:
            updates["activity_date"] = date.fromisoformat(str(fields["activity_date"]))
        except ValueError:
            raise HTTPException(status_code=422, detail="Invalid activity_date format (expected YYYY-MM-DD)")
    if "description" in fields:
        updates["description"] = fields["description"]
    if "position_or_result" in fields:
        updates["position_or_result"] = fields["position_or_result"]

    file_info = None
    if uploaded_file is not None:
        validate_file(uploaded_file)
        file_info = await save_upload(uploaded_file)

    with get_activity_ocr_lock(activity_id):
        bump_ocr_generation(activity_id)
        db.expire_all()

        activity = db.query(Activity).filter(Activity.id == activity_id).first()
        if not activity:
            raise HTTPException(status_code=404, detail="Activity not found")
        if activity.student_id != current_user.id:
            raise HTTPException(status_code=403, detail="Not authorized to resubmit this activity")
        if activity.status not in (ActivityStatus.REJECTED, ActivityStatus.FLAGGED):
            raise HTTPException(
                status_code=400,
                detail=f"Only REJECTED or FLAGGED activities can be resubmitted (current: {activity.status.value})",
            )

        for attr, val in updates.items():
            setattr(activity, attr, val)

        old_proof_path = activity.proof_file_path
        if file_info is not None:
            activity.proof_file_path = file_info["file_path"]
            activity.proof_file_hash = file_info["file_hash"]
            activity.proof_mime_type = file_info["mime_type"]

        activity.status = ActivityStatus.PENDING
        activity.points_awarded = None

        ocr = db.query(OCRResult).filter(OCRResult.activity_id == activity.id).first()
        if ocr is None:
            ocr = OCRResult(activity_id=activity.id, status=OCRStatus.pending, mismatch_flags=[])
            db.add(ocr)
        else:
            ocr.status = OCRStatus.pending
            ocr.extracted_text = ""
            ocr.extracted_name = None
            ocr.extracted_event = None
            ocr.extracted_date = None
            ocr.match_score_name = None
            ocr.match_score_event = None
            ocr.match_score_date = None
            ocr.overall_confidence = None
            ocr.error_message = None
            ocr.mismatch_flags = []
            ocr.processed_at = None

        # Clear stale OCR-derived anomaly flags so the new submission's background OCR evaluates fresh
        db.query(AnomalyFlag).filter(
            AnomalyFlag.activity_id == activity.id,
            AnomalyFlag.rule_code.in_(OCR_RULE_CODES),
        ).delete(synchronize_session=False)

        db.flush()

        run_fast_anomaly_checks(db, activity.id, commit=False)
        if has_medium_or_high_flags(db, activity.id):
            activity.status = ActivityStatus.FLAGGED
        db.commit()

        if file_info is not None and old_proof_path and old_proof_path != activity.proof_file_path:
            _safe_delete_unshared_proof(db, old_proof_path, exclude_activity_id=activity.id)

        note = fields.get("note") or fields.get("remarks")
        audit_log(
            db,
            actor_id=current_user.id,
            action="ACTIVITY_RESUBMITTED",
            entity_type="ACTIVITY",
            entity_id=activity.id,
            details={"note": note, "file_replaced": uploaded_file is not None},
        )

        gen = bump_ocr_generation(activity.id)
        _enqueue_ocr_background(background_tasks, activity.id, expected_gen=gen)

        loaded = _activity_query(db).filter(Activity.id == activity.id).first()
        return _attach_computed_fields(loaded)


@router.delete("/{activity_id}")
def delete_activity(
    activity_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
):
    """Allow student owner to withdraw/delete a non-approved activity."""
    with get_activity_ocr_lock(activity_id):
        db.expire_all()
        activity = db.query(Activity).filter(Activity.id == activity_id).first()
        if not activity:
            raise HTTPException(status_code=404, detail="Activity not found")
        if activity.student_id != current_user.id:
            raise HTTPException(status_code=403, detail="Not authorized to delete this activity")
        if activity.status == ActivityStatus.APPROVED:
            raise HTTPException(status_code=400, detail="Cannot delete an already approved activity")

        bump_ocr_generation(activity_id)
        proof_path = activity.proof_file_path
        _safe_delete_unshared_proof(db, proof_path, exclude_activity_id=activity.id)

        db.delete(activity)
        db.commit()

        audit_log(
            db,
            actor_id=current_user.id,
            action="ACTIVITY_WITHDRAWN",
            entity_type="ACTIVITY",
            entity_id=activity_id,
        )
        return {"message": "Activity deleted"}
