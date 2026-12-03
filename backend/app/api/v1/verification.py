from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import case, func, or_
from sqlalchemy.orm import Session, joinedload

from app.api.v1.activities import _activity_query, _attach_computed_fields, _parse_enum
from app.core.deps import require_roles
from app.db.session import get_db
from app.models.activity import Activity, ActivityCategory, ActivityStatus
from app.models.user import User, UserRole
from app.models.verification import Verification
from app.schemas.activity import (
    ActivityListResponse,
    ActivityResponse,
    BulkDecisionRequest,
    BulkDecisionResponse,
    VerificationDecisionRequest,
)
from app.schemas.user import StudentRosterResponse
from app.services.audit_service import log as audit_log
from app.services.scoring_service import calculate_points
from app.tasks.background_tasks import bump_ocr_generation, get_activity_ocr_lock

router = APIRouter()


@router.get("/queue", response_model=ActivityListResponse)
def get_verification_queue(
    status: Optional[str] = None,
    category: Optional[str] = None,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("faculty", "admin")),
):
    """Get pending/flagged activities for faculty/admin review with computed fields."""
    count_query = (
        db.query(Activity)
        .join(User, Activity.student_id == User.id)
        .filter(Activity.status.in_([ActivityStatus.PENDING, ActivityStatus.FLAGGED]))
    )
    data_query = (
        _activity_query(db)
        .join(User, Activity.student_id == User.id)
        .filter(Activity.status.in_([ActivityStatus.PENDING, ActivityStatus.FLAGGED]))
    )

    if current_user.role.value == "faculty" and current_user.department_id:
        count_query = count_query.filter(User.department_id == current_user.department_id)
        data_query = data_query.filter(User.department_id == current_user.department_id)

    if status:
        parsed_status = _parse_enum(ActivityStatus, status, "status")
        count_query = count_query.filter(Activity.status == parsed_status)
        data_query = data_query.filter(Activity.status == parsed_status)
    if category:
        parsed_cat = _parse_enum(ActivityCategory, category, "category")
        count_query = count_query.filter(Activity.category == parsed_cat)
        data_query = data_query.filter(Activity.category == parsed_cat)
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
        data_query.order_by(Activity.created_at.asc(), Activity.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    for item in items:
        _attach_computed_fields(item)

    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/history", response_model=ActivityListResponse)
def get_verification_history(
    status: Optional[str] = None,
    category: Optional[str] = None,
    department_id: Optional[int] = None,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("faculty", "admin")),
):
    """Get reviewed (APPROVED/REJECTED) activities with verifier details."""
    reviewed_statuses = [ActivityStatus.APPROVED, ActivityStatus.REJECTED]
    count_query = (
        db.query(Activity)
        .join(User, Activity.student_id == User.id)
        .filter(Activity.status.in_(reviewed_statuses))
    )
    data_query = (
        _activity_query(db)
        .join(User, Activity.student_id == User.id)
        .filter(Activity.status.in_(reviewed_statuses))
    )

    if current_user.role.value == "faculty" and current_user.department_id:
        count_query = count_query.filter(User.department_id == current_user.department_id)
        data_query = data_query.filter(User.department_id == current_user.department_id)
    elif department_id is not None:
        count_query = count_query.filter(User.department_id == department_id)
        data_query = data_query.filter(User.department_id == department_id)

    if status:
        parsed_status = _parse_enum(ActivityStatus, status, "status")
        count_query = count_query.filter(Activity.status == parsed_status)
        data_query = data_query.filter(Activity.status == parsed_status)
    if category:
        parsed_cat = _parse_enum(ActivityCategory, category, "category")
        count_query = count_query.filter(Activity.category == parsed_cat)
        data_query = data_query.filter(Activity.category == parsed_cat)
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
        data_query.order_by(Activity.updated_at.desc(), Activity.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    for item in items:
        _attach_computed_fields(item)

    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/students", response_model=StudentRosterResponse)
def list_students_for_verification(
    department_id: Optional[int] = None,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("faculty", "admin")),
):
    """List students with activity & point summaries (accessible to faculty and admin)."""
    query = (
        db.query(User)
        .options(joinedload(User.department))
        .filter(User.role == UserRole.student)
    )
    if department_id is not None:
        query = query.filter(User.department_id == department_id)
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
    students = (
        query.order_by(User.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    student_ids = [s.id for s in students]
    stats_map = {}
    if student_ids:
        agg_rows = (
            db.query(
                Activity.student_id,
                func.count(Activity.id).label("total_activities"),
                func.sum(case((Activity.status == ActivityStatus.APPROVED, 1), else_=0)).label("approved_activities"),
                func.sum(
                    case(
                        (Activity.status.in_([ActivityStatus.PENDING, ActivityStatus.FLAGGED]), 1),
                        else_=0,
                    )
                ).label("pending_activities"),
                func.coalesce(
                    func.sum(
                        case(
                            (Activity.status == ActivityStatus.APPROVED, func.coalesce(Activity.points_awarded, 0)),
                            else_=0,
                        )
                    ),
                    0,
                ).label("total_points"),
            )
            .filter(Activity.student_id.in_(student_ids))
            .group_by(Activity.student_id)
            .all()
        )
        stats_map = {
            row.student_id: {
                "total_activities": int(row.total_activities or 0),
                "approved_activities": int(row.approved_activities or 0),
                "pending_activities": int(row.pending_activities or 0),
                "total_points": int(row.total_points or 0),
            }
            for row in agg_rows
        }

    items = []
    for s in students:
        st = stats_map.get(s.id, {})
        items.append(
            {
                "id": s.id,
                "full_name": s.full_name,
                "email": s.email,
                "enrollment_no": s.enrollment_no,
                "year": s.year,
                "department_id": s.department_id,
                "department_name": s.department_name,
                "is_active": bool(s.is_active),
                "total_activities": st.get("total_activities", 0),
                "approved_activities": st.get("approved_activities", 0),
                "pending_activities": st.get("pending_activities", 0),
                "total_points": st.get("total_points", 0),
            }
        )

    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/students/{student_id}/activities", response_model=ActivityListResponse)
def get_student_activities_for_review(
    student_id: int,
    status: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("faculty", "admin")),
):
    """Get all activities (all statuses) for a specific student."""
    student = db.query(User).filter(User.id == student_id, User.role == UserRole.student).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    count_query = db.query(Activity).filter(Activity.student_id == student_id)
    data_query = _activity_query(db).filter(Activity.student_id == student_id)
    if status:
        parsed_status = _parse_enum(ActivityStatus, status, "status")
        count_query = count_query.filter(Activity.status == parsed_status)
        data_query = data_query.filter(Activity.status == parsed_status)

    total = count_query.count()
    items = (
        data_query.order_by(Activity.activity_date.desc(), Activity.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    for item in items:
        _attach_computed_fields(item)

    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.post("/bulk-decision", response_model=BulkDecisionResponse)
def bulk_decision(
    payload: BulkDecisionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("faculty", "admin")),
):
    """Bulk approve or reject PENDING/FLAGGED activities."""
    if payload.decision == "REJECTED" and not (payload.remarks and payload.remarks.strip()):
        raise HTTPException(status_code=400, detail="Remarks are required for rejection")

    succeeded = []
    failed = []
    seen_ids = set()

    for act_id in payload.activity_ids:
        if act_id in seen_ids:
            continue
        seen_ids.add(act_id)

        with get_activity_ocr_lock(act_id):
            db.expire_all()
            activity = (
                db.query(Activity)
                .options(joinedload(Activity.student))
                .filter(Activity.id == act_id)
                .first()
            )
            if not activity:
                failed.append({"activity_id": act_id, "reason": "Activity not found"})
                continue

            if (
                current_user.role.value == "faculty"
                and current_user.department_id is not None
                and activity.student
                and activity.student.department_id != current_user.department_id
            ):
                failed.append({"activity_id": act_id, "reason": "Activity belongs to another department"})
                continue

            if activity.status not in (ActivityStatus.PENDING, ActivityStatus.FLAGGED):
                failed.append(
                    {"activity_id": act_id, "reason": f"Activity is already {activity.status.value}"}
                )
                continue

            verification = Verification(
                activity_id=activity.id,
                verifier_id=current_user.id,
                decision=payload.decision,
                remarks=payload.remarks.strip() if payload.remarks else None,
            )
            db.add(verification)

            if payload.decision == "APPROVED":
                activity.status = ActivityStatus.APPROVED
                activity.points_awarded = calculate_points(db, activity)
                action_name = "ACTIVITY_APPROVED"
            else:
                activity.status = ActivityStatus.REJECTED
                activity.points_awarded = None
                action_name = "ACTIVITY_REJECTED"

            bump_ocr_generation(act_id)
            db.commit()
            audit_log(
                db,
                actor_id=current_user.id,
                action=action_name,
                entity_type="ACTIVITY",
                entity_id=activity.id,
                details={"remarks": payload.remarks, "bulk": True},
            )
            succeeded.append(act_id)

    return {
        "processed": len(seen_ids),
        "succeeded": succeeded,
        "failed": failed,
    }


@router.post("/{activity_id}/decision", response_model=ActivityResponse)
def make_decision(
    activity_id: int,
    decision_in: VerificationDecisionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("faculty", "admin")),
):
    """Approve or reject an activity."""
    with get_activity_ocr_lock(activity_id):
        db.expire_all()
        activity = (
            db.query(Activity)
            .options(joinedload(Activity.student))
            .filter(Activity.id == activity_id)
            .first()
        )
        if not activity:
            raise HTTPException(status_code=404, detail="Activity not found")

        if (
            current_user.role.value == "faculty"
            and current_user.department_id is not None
            and activity.student
            and activity.student.department_id != current_user.department_id
        ):
            raise HTTPException(status_code=403, detail="Cannot review activities from another department")

        if activity.status not in [ActivityStatus.PENDING, ActivityStatus.FLAGGED]:
            raise HTTPException(status_code=400, detail=f"Activity is already {activity.status.value}")

        if decision_in.decision == "REJECTED" and not (decision_in.remarks and decision_in.remarks.strip()):
            raise HTTPException(status_code=400, detail="Remarks are required for rejection")

        clean_remarks = decision_in.remarks.strip() if decision_in.remarks else None
        verification = Verification(
            activity_id=activity.id,
            verifier_id=current_user.id,
            decision=decision_in.decision,
            remarks=clean_remarks,
        )
        db.add(verification)

        if decision_in.decision == "APPROVED":
            activity.status = ActivityStatus.APPROVED
            activity.points_awarded = calculate_points(db, activity)
            action_name = "ACTIVITY_APPROVED"
        else:
            activity.status = ActivityStatus.REJECTED
            activity.points_awarded = None
            action_name = "ACTIVITY_REJECTED"

        bump_ocr_generation(activity_id)
        db.commit()

        audit_log(
            db,
            actor_id=current_user.id,
            action=action_name,
            entity_type="ACTIVITY",
            entity_id=activity.id,
            details={"remarks": clean_remarks},
        )

        loaded = _activity_query(db).filter(Activity.id == activity.id).first()
        return _attach_computed_fields(loaded)
