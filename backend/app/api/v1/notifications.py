from datetime import date, timedelta
from typing import List
from fastapi import APIRouter, Depends
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_active_user
from app.db.session import get_db
from app.models.activity import Activity, ActivityStatus
from app.models.anomaly_flag import AnomalyFlag, AnomalySeverity
from app.models.audit_log import AuditLog
from app.models.event import Event
from app.models.ocr_result import OCRResult, OCRStatus
from app.models.user import User
from app.models.verification import Verification
from app.schemas.notification import NotificationItem, NotificationListResponse

router = APIRouter()


@router.get("", response_model=NotificationListResponse)
def get_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Return role-aware notifications synthesized from real DB state."""
    items: List[NotificationItem] = []
    role = current_user.role.value

    if role == "student":
        # 1. Recent verification decisions on student's activities
        verifications = (
            db.query(Verification)
            .join(Activity, Verification.activity_id == Activity.id)
            .options(joinedload(Verification.activity))
            .filter(Activity.student_id == current_user.id)
            .order_by(Verification.decided_at.desc(), Verification.id.desc())
            .limit(10)
            .all()
        )
        for v in verifications:
            act = v.activity
            if not act:
                continue
            is_approved = v.decision.value == "APPROVED"
            items.append(
                NotificationItem(
                    id=f"verification-{v.id}",
                    title=f"Activity {v.decision.value.title()}",
                    message=(
                        f"'{act.title}' was approved (+{act.points_awarded or 0} pts)."
                        if is_approved
                        else f"'{act.title}' was rejected: {v.remarks or 'Review faculty remarks.'}"
                    ),
                    type="success" if is_approved else "warning",
                    entity_type="ACTIVITY",
                    entity_id=act.id,
                    is_read=False,
                    created_at=v.decided_at,
                )
            )

        # 2. Flagged activities or OCR failures on student's submissions
        student_alerts = (
            db.query(Activity)
            .options(joinedload(Activity.ocr_result))
            .filter(Activity.student_id == current_user.id)
            .order_by(Activity.updated_at.desc(), Activity.id.desc())
            .limit(10)
            .all()
        )
        for act in student_alerts:
            if act.status == ActivityStatus.FLAGGED:
                items.append(
                    NotificationItem(
                        id=f"flagged-{act.id}",
                        title="Submission Flagged for Review",
                        message=f"'{act.title}' was flagged by automated checks and awaits faculty verification.",
                        type="warning",
                        entity_type="ACTIVITY",
                        entity_id=act.id,
                        is_read=False,
                        created_at=act.updated_at or act.created_at,
                    )
                )
            elif act.ocr_result and act.ocr_result.status == OCRStatus.failed:
                items.append(
                    NotificationItem(
                        id=f"ocr-failed-{act.id}",
                        title="Certificate Extraction Issue",
                        message=f"Automated OCR could not read proof for '{act.title}'. You may resubmit a clearer file.",
                        type="error",
                        entity_type="ACTIVITY",
                        entity_id=act.id,
                        is_read=False,
                        created_at=act.ocr_result.processed_at or act.created_at,
                    )
                )

        # 3. Upcoming active events in student's department or campus-wide
        upcoming_cutoff = date.today() - timedelta(days=1)
        events_q = db.query(Event).filter(
            Event.is_active == True,
            Event.event_date >= upcoming_cutoff,
        )
        if current_user.department_id is not None:
            events_q = events_q.filter(
                or_(Event.department_id == current_user.department_id, Event.department_id.is_(None))
            )
        for ev in events_q.order_by(Event.event_date.asc()).limit(5).all():
            items.append(
                NotificationItem(
                    id=f"event-{ev.id}",
                    title="Upcoming Campus Event",
                    message=f"{ev.title} on {ev.event_date} ({ev.category.value}).",
                    type="info",
                    entity_type="EVENT",
                    entity_id=ev.id,
                    is_read=False,
                    created_at=ev.created_at,
                )
            )

    elif role == "faculty":
        # Pending/flagged queue items in department
        queue_q = (
            db.query(Activity)
            .join(User, Activity.student_id == User.id)
            .options(joinedload(Activity.student))
            .filter(Activity.status.in_([ActivityStatus.PENDING, ActivityStatus.FLAGGED]))
        )
        if current_user.department_id is not None:
            queue_q = queue_q.filter(User.department_id == current_user.department_id)
        pending_items = queue_q.order_by(Activity.created_at.desc()).limit(10).all()
        for act in pending_items:
            stu_name = act.student.full_name if act.student else "Student"
            is_flagged = act.status == ActivityStatus.FLAGGED
            items.append(
                NotificationItem(
                    id=f"review-{act.id}",
                    title="Flagged Activity Alert" if is_flagged else "Pending Verification",
                    message=f"{stu_name} submitted '{act.title}' ({act.status.value}).",
                    type="warning" if is_flagged else "info",
                    entity_type="ACTIVITY",
                    entity_id=act.id,
                    is_read=False,
                    created_at=act.created_at,
                )
            )

    else:  # admin
        flagged_acts = (
            db.query(Activity)
            .options(joinedload(Activity.student))
            .filter(Activity.status == ActivityStatus.FLAGGED)
            .order_by(Activity.created_at.desc())
            .limit(8)
            .all()
        )
        for act in flagged_acts:
            stu_name = act.student.full_name if act.student else "Student"
            items.append(
                NotificationItem(
                    id=f"admin-flag-{act.id}",
                    title="Anomaly Flag Raised",
                    message=f"Activity '{act.title}' by {stu_name} is FLAGGED for oversight.",
                    type="warning",
                    entity_type="ACTIVITY",
                    entity_id=act.id,
                    is_read=False,
                    created_at=act.created_at,
                )
            )

        high_flags = (
            db.query(AnomalyFlag)
            .filter(AnomalyFlag.severity == AnomalySeverity.high)
            .order_by(AnomalyFlag.created_at.desc())
            .limit(5)
            .all()
        )
        for fl in high_flags:
            items.append(
                NotificationItem(
                    id=f"anomaly-{fl.id}",
                    title=f"High Severity Anomaly: {fl.rule_code}",
                    message=fl.message,
                    type="error",
                    entity_type="ACTIVITY",
                    entity_id=fl.activity_id,
                    is_read=False,
                    created_at=fl.created_at,
                )
            )

        recent_logs = (
            db.query(AuditLog)
            .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
            .limit(5)
            .all()
        )
        for entry in recent_logs:
            items.append(
                NotificationItem(
                    id=f"audit-{entry.id}",
                    title=entry.action.replace("_", " ").title(),
                    message=f"{entry.entity_type} #{entry.entity_id or '-'} recorded.",
                    type="info",
                    entity_type=entry.entity_type,
                    entity_id=entry.entity_id,
                    is_read=True,
                    created_at=entry.created_at,
                )
            )

    unread_count = sum(1 for item in items if not item.is_read)
    return {"items": items, "total": len(items), "unread_count": unread_count}
