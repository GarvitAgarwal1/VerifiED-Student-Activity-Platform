from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.db.session import get_db
from app.models.activity import Activity, ActivityStatus
from app.models.portfolio import Portfolio
from app.models.user import User
from app.schemas.activity import PublicVerifyResponse

router = APIRouter()


@router.get("/verify/{verification_token}", response_model=PublicVerifyResponse)
def verify_portfolio(
    verification_token: str,
    db: Session = Depends(get_db),
):
    """Publicly verify a student's portfolio using the token."""
    portfolio = (
        db.query(Portfolio)
        .options(joinedload(Portfolio.student).joinedload(User.department))
        .filter(Portfolio.verification_token == verification_token)
        .first()
    )
    if not portfolio:
        raise HTTPException(status_code=404, detail="Invalid verification token")

    student = portfolio.student
    activities = (
        db.query(Activity)
        .filter(
            Activity.student_id == student.id,
            Activity.status == ActivityStatus.APPROVED,
        )
        .order_by(Activity.activity_date.desc())
        .all()
    )

    total_points = (
        db.query(func.coalesce(func.sum(Activity.points_awarded), 0))
        .filter(
            Activity.student_id == student.id,
            Activity.status == ActivityStatus.APPROVED,
        )
        .scalar()
    )

    category_breakdown = {}
    act_list = []
    for a in activities:
        cat_val = a.category.value
        pts = int(a.points_awarded or 0)
        if cat_val not in category_breakdown:
            category_breakdown[cat_val] = {"count": 0, "points": 0}
        category_breakdown[cat_val]["count"] += 1
        category_breakdown[cat_val]["points"] += pts
        act_list.append(
            {
                "id": a.id,
                "title": a.title,
                "category": cat_val,
                "level": a.level.value,
                "date": str(a.activity_date),
                "activity_date": str(a.activity_date),
                "organizer": a.organizer,
                "position_or_result": a.position_or_result,
                "points": pts,
                "points_awarded": pts,
            }
        )

    dept_name = student.department.name if student.department else None
    pdf_url = f"/api/v1/uploads/{portfolio.file_path}" if portfolio.file_path else None

    return {
        "valid": True,
        "verification_token": portfolio.verification_token,
        "version": portfolio.version,
        "student_name": student.full_name,
        "department": dept_name,
        "department_name": dept_name,
        "enrollment_no": student.enrollment_no,
        "year": student.year,
        "total_points": int(total_points or 0),
        "approved_count": len(act_list),
        "verified_activities": act_list,
        "activities": act_list,
        "category_breakdown": category_breakdown,
        "file_path": portfolio.file_path,
        "pdf_url": pdf_url,
        "generated_at": portfolio.generated_at,
        "authenticity": "VERIFIED",
    }
