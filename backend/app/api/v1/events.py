import csv
import io
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_active_user, require_roles
from app.db.session import get_db
from app.models.activity import Activity, ActivitySource, ActivityStatus
from app.models.attendance import Attendance
from app.models.department import Department
from app.models.event import Event
from app.models.user import User
from app.schemas.activity import CheckinRequest, EventCreate, EventListResponse, EventResponse
from app.schemas.event import EventAttendeesResponse, EventUpdate
from app.services.audit_service import log as audit_log
from app.services.qr_service import generate_qr_image

router = APIRouter()


def _load_event(db: Session, event_id: int) -> Optional[Event]:
    return (
        db.query(Event)
        .options(joinedload(Event.organizer), joinedload(Event.department))
        .filter(Event.id == event_id)
        .first()
    )


@router.post("", response_model=EventResponse)
def create_event(
    event_in: EventCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("faculty", "admin")),
):
    """Create a new event with a secure QR token."""
    if event_in.department_id is not None:
        dept = db.query(Department).filter(Department.id == event_in.department_id).first()
        if not dept:
            raise HTTPException(status_code=400, detail="Invalid department_id")

    token = secrets.token_urlsafe(32)
    expires = datetime.now(timezone.utc) + timedelta(hours=event_in.qr_expires_hours or 24)

    event = Event(
        title=event_in.title.strip(),
        description=event_in.description,
        organizer_id=current_user.id,
        department_id=event_in.department_id,
        event_date=event_in.event_date,
        level=event_in.level,
        category=event_in.category,
        qr_token=token,
        qr_expires_at=expires,
        is_active=True,
    )
    db.add(event)
    db.commit()

    loaded = _load_event(db, event.id)
    loaded.attendee_count = 0

    audit_log(
        db,
        actor_id=current_user.id,
        action="EVENT_CREATED",
        entity_type="EVENT",
        entity_id=event.id,
    )
    return loaded


@router.get("", response_model=EventListResponse)
def list_events(
    is_active: Optional[bool] = None,
    department_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """List events with organizer, department, and attendee counts."""
    query = db.query(Event).options(joinedload(Event.organizer), joinedload(Event.department))
    if is_active is not None:
        query = query.filter(Event.is_active == is_active)
    if department_id is not None:
        query = query.filter(Event.department_id == department_id)

    items = query.order_by(Event.created_at.desc(), Event.id.desc()).all()
    event_ids = [ev.id for ev in items]
    counts = {}
    if event_ids:
        rows = (
            db.query(Attendance.event_id, func.count(Attendance.id))
            .filter(Attendance.event_id.in_(event_ids))
            .group_by(Attendance.event_id)
            .all()
        )
        counts = {ev_id: int(cnt) for ev_id, cnt in rows}

    for item in items:
        item.attendee_count = counts.get(item.id, 0)

    return {"items": items, "total": len(items)}


@router.post("/checkin")
def qr_checkin(
    checkin_in: CheckinRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
):
    """Student scans event QR token to check in."""
    event = (
        db.query(Event)
        .options(joinedload(Event.organizer))
        .filter(Event.qr_token == checkin_in.qr_token)
        .first()
    )
    if not event:
        raise HTTPException(status_code=404, detail="Invalid QR token")

    now_utc = datetime.now(timezone.utc)
    is_expired = False
    if event.qr_expires_at is not None:
        expires_at = event.qr_expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        is_expired = expires_at < now_utc

    if not event.is_active or is_expired:
        raise HTTPException(status_code=400, detail="Event QR is inactive or expired")

    existing = (
        db.query(Attendance)
        .filter(Attendance.event_id == event.id, Attendance.student_id == current_user.id)
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Already checked in to this event")

    activity = Activity(
        student_id=current_user.id,
        title=f"Attended: {event.title}",
        category=event.category,
        level=event.level,
        activity_date=event.event_date,
        organizer=event.organizer.full_name if event.organizer else "Unknown",
        status=ActivityStatus.PENDING,
        source=ActivitySource.qr_checkin,
        event_id=event.id,
    )
    db.add(activity)
    db.flush()

    attendance = Attendance(
        event_id=event.id,
        student_id=current_user.id,
        activity_id=activity.id,
    )
    db.add(attendance)
    db.commit()

    audit_log(
        db,
        actor_id=current_user.id,
        action="QR_CHECKIN",
        entity_type="EVENT",
        entity_id=event.id,
    )

    return {"message": "Successfully checked in", "activity_id": activity.id}


@router.patch("/{event_id}", response_model=EventResponse)
def update_event(
    event_id: int,
    event_in: EventUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("faculty", "admin")),
):
    """Edit event details or toggle is_active (organizer or admin only)."""
    event = db.query(Event).filter(Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")

    if current_user.role.value != "admin" and event.organizer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to modify this event")

    if "department_id" in event_in.model_fields_set:
        if event_in.department_id is not None:
            dept = db.query(Department).filter(Department.id == event_in.department_id).first()
            if not dept:
                raise HTTPException(status_code=400, detail="Invalid department_id")
        event.department_id = event_in.department_id

    if event_in.title is not None:
        event.title = event_in.title.strip()
    if "description" in event_in.model_fields_set:
        event.description = event_in.description
    if event_in.event_date is not None:
        event.event_date = event_in.event_date
    if event_in.level is not None:
        event.level = event_in.level
    if event_in.category is not None:
        event.category = event_in.category
    if event_in.is_active is not None:
        event.is_active = event_in.is_active
    if event_in.qr_expires_hours is not None:
        event.qr_expires_at = datetime.now(timezone.utc) + timedelta(hours=event_in.qr_expires_hours)

    db.commit()

    audit_log(
        db,
        actor_id=current_user.id,
        action="EVENT_UPDATED",
        entity_type="EVENT",
        entity_id=event.id,
        details={"is_active": event.is_active},
    )

    loaded = _load_event(db, event.id)
    loaded.attendee_count = int(
        db.query(func.count(Attendance.id)).filter(Attendance.event_id == event.id).scalar() or 0
    )
    return loaded


@router.get("/{event_id}/qr")
def get_event_qr(
    event_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("faculty", "admin")),
):
    """Return the QR code PNG image for the event."""
    event = db.query(Event).filter(Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")

    qr_bytes = generate_qr_image(event.qr_token)
    return Response(content=qr_bytes, media_type="image/png")


@router.get("/{event_id}/attendees", response_model=EventAttendeesResponse)
def get_event_attendees(
    event_id: int,
    format: str = Query("json", pattern="^(json|csv)$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("faculty", "admin")),
):
    """Get attendee list for an event in JSON or CSV format (faculty/admin)."""
    event = db.query(Event).filter(Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found")

    attendances = (
        db.query(Attendance)
        .options(
            joinedload(Attendance.student).joinedload(User.department),
            joinedload(Attendance.activity),
        )
        .filter(Attendance.event_id == event_id)
        .order_by(Attendance.checked_in_at.asc(), Attendance.id.asc())
        .all()
    )

    items = []
    for att in attendances:
        stu = att.student
        act = att.activity
        items.append(
            {
                "attendance_id": att.id,
                "student_id": att.student_id,
                "student_name": stu.full_name if stu else "Unknown",
                "email": stu.email if stu else "",
                "enrollment_no": stu.enrollment_no if stu else None,
                "department_name": stu.department_name if stu else None,
                "year": stu.year if stu else None,
                "checked_in_at": att.checked_in_at,
                "activity_id": att.activity_id,
                "activity_status": act.status.value if act else None,
            }
        )

    if format == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([
            "Attendance ID",
            "Student Name",
            "Email",
            "Enrollment No",
            "Department",
            "Year",
            "Checked In At",
            "Activity ID",
            "Activity Status",
        ])
        for row in items:
            writer.writerow([
                row["attendance_id"],
                row["student_name"],
                row["email"],
                row["enrollment_no"] or "",
                row["department_name"] or "",
                row["year"] or "",
                row["checked_in_at"].isoformat() if row["checked_in_at"] else "",
                row["activity_id"] or "",
                row["activity_status"] or "",
            ])
        return Response(
            content=buf.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="event_{event_id}_attendees.csv"'},
        )

    return {
        "event_id": event.id,
        "event_title": event.title,
        "items": items,
        "total": len(items),
    }
