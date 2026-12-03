from fastapi import APIRouter, Depends
from sqlalchemy import case, func
from sqlalchemy.orm import Session, joinedload

from app.core.deps import require_roles
from app.db.session import get_db
from app.models.activity import Activity, ActivityStatus
from app.models.anomaly_flag import AnomalyFlag
from app.models.department import Department
from app.models.user import User, UserRole
from app.schemas.analytics import AnalyticsOverviewResponse

router = APIRouter()


@router.get("/overview", response_model=AnalyticsOverviewResponse)
def get_analytics_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "faculty")),
):
    """Return real-time SQLAlchemy aggregates across users, departments, and activities."""
    total_users = int(db.query(func.count(User.id)).scalar() or 0)
    total_students = int(
        db.query(func.count(User.id)).filter(User.role == UserRole.student).scalar() or 0
    )
    total_faculty = int(
        db.query(func.count(User.id)).filter(User.role == UserRole.faculty).scalar() or 0
    )
    departments = db.query(Department).order_by(Department.id.asc()).all()
    total_departments = len(departments)

    status_rows = (
        db.query(Activity.status, func.count(Activity.id))
        .group_by(Activity.status)
        .all()
    )
    status_counts = {status_val.value: int(cnt) for status_val, cnt in status_rows}
    approved_count = status_counts.get(ActivityStatus.APPROVED.value, 0)
    pending_count = status_counts.get(ActivityStatus.PENDING.value, 0)
    flagged_count = status_counts.get(ActivityStatus.FLAGGED.value, 0)
    rejected_count = status_counts.get(ActivityStatus.REJECTED.value, 0)
    total_activities = approved_count + pending_count + flagged_count + rejected_count

    total_points_awarded = int(
        db.query(func.coalesce(func.sum(Activity.points_awarded), 0))
        .filter(Activity.status == ActivityStatus.APPROVED)
        .scalar()
        or 0
    )
    approval_rate = (
        round((approved_count / total_activities) * 100.0, 1)
        if total_activities > 0
        else 0.0
    )
    anomaly_flags_count = int(db.query(func.count(AnomalyFlag.id)).scalar() or 0)

    # Monthly trends grouped by YYYY-MM
    month_expr = func.strftime("%Y-%m", Activity.activity_date)
    monthly_rows = (
        db.query(
            month_expr.label("month"),
            func.count(Activity.id).label("total"),
            func.sum(case((Activity.status == ActivityStatus.APPROVED, 1), else_=0)).label("approved"),
            func.sum(case((Activity.status == ActivityStatus.REJECTED, 1), else_=0)).label("rejected"),
            func.sum(case((Activity.status == ActivityStatus.PENDING, 1), else_=0)).label("pending"),
            func.sum(case((Activity.status == ActivityStatus.FLAGGED, 1), else_=0)).label("flagged"),
        )
        .group_by(month_expr)
        .order_by(month_expr.asc())
        .all()
    )
    monthly_trends = [
        {
            "month": row.month or "Unknown",
            "total": int(row.total or 0),
            "approved": int(row.approved or 0),
            "rejected": int(row.rejected or 0),
            "pending": int(row.pending or 0),
            "flagged": int(row.flagged or 0),
        }
        for row in monthly_rows
        if row.month
    ]

    # Category distribution
    cat_rows = (
        db.query(
            Activity.category,
            func.count(Activity.id).label("count"),
            func.sum(case((Activity.status == ActivityStatus.APPROVED, 1), else_=0)).label("approved_count"),
            func.coalesce(
                func.sum(
                    case(
                        (Activity.status == ActivityStatus.APPROVED, func.coalesce(Activity.points_awarded, 0)),
                        else_=0,
                    )
                ),
                0,
            ).label("points"),
        )
        .group_by(Activity.category)
        .order_by(func.count(Activity.id).desc())
        .all()
    )
    category_distribution = [
        {
            "category": row.category.value,
            "count": int(row.count or 0),
            "approved_count": int(row.approved_count or 0),
            "points": int(row.points or 0),
        }
        for row in cat_rows
    ]

    # Top students by approved points
    top_rows = (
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
            ).label("total_points"),
            func.sum(case((Activity.status == ActivityStatus.APPROVED, 1), else_=0)).label("approved_count"),
        )
        .outerjoin(Activity, Activity.student_id == User.id)
        .filter(User.role == UserRole.student)
        .group_by(User.id)
        .order_by(
            func.coalesce(
                func.sum(
                    case(
                        (Activity.status == ActivityStatus.APPROVED, func.coalesce(Activity.points_awarded, 0)),
                        else_=0,
                    )
                ),
                0,
            ).desc(),
            User.id.asc(),
        )
        .limit(10)
        .all()
    )
    top_ids = [r.id for r in top_rows]
    users_by_id = {}
    if top_ids:
        loaded_top = (
            db.query(User)
            .options(joinedload(User.department))
            .filter(User.id.in_(top_ids))
            .all()
        )
        users_by_id = {u.id: u for u in loaded_top}

    top_students = []
    for row in top_rows:
        u = users_by_id.get(row.id)
        if not u:
            continue
        top_students.append(
            {
                "id": u.id,
                "full_name": u.full_name,
                "enrollment_no": u.enrollment_no,
                "department_name": u.department_name,
                "total_points": int(row.total_points or 0),
                "approved_count": int(row.approved_count or 0),
            }
        )

    # Department breakdown starting from ALL departments in DB ordered by id
    user_dept_rows = (
        db.query(
            User.department_id,
            func.sum(case((User.role == UserRole.student, 1), else_=0)).label("student_count"),
            func.sum(case((User.role == UserRole.faculty, 1), else_=0)).label("faculty_count"),
        )
        .filter(User.department_id.isnot(None))
        .group_by(User.department_id)
        .all()
    )
    user_counts_by_dept = {
        row.department_id: (int(row.student_count or 0), int(row.faculty_count or 0))
        for row in user_dept_rows
    }

    act_dept_rows = (
        db.query(
            User.department_id,
            func.count(Activity.id).label("total_activities"),
            func.sum(case((Activity.status == ActivityStatus.APPROVED, 1), else_=0)).label("approved_count"),
            func.sum(case((Activity.status == ActivityStatus.PENDING, 1), else_=0)).label("pending_count"),
            func.sum(case((Activity.status == ActivityStatus.FLAGGED, 1), else_=0)).label("flagged_count"),
            func.sum(case((Activity.status == ActivityStatus.REJECTED, 1), else_=0)).label("rejected_count"),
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
        .join(User, Activity.student_id == User.id)
        .filter(User.department_id.isnot(None))
        .group_by(User.department_id)
        .all()
    )
    act_stats_by_dept = {
        row.department_id: {
            "total_activities": int(row.total_activities or 0),
            "approved_count": int(row.approved_count or 0),
            "pending_count": int(row.pending_count or 0),
            "flagged_count": int(row.flagged_count or 0),
            "rejected_count": int(row.rejected_count or 0),
            "total_points": int(row.total_points or 0),
        }
        for row in act_dept_rows
    }

    department_breakdown = []
    for dept in departments:
        stu_cnt, fac_cnt = user_counts_by_dept.get(dept.id, (0, 0))
        stats = act_stats_by_dept.get(dept.id, {})
        department_breakdown.append(
            {
                "id": dept.id,
                "department_id": dept.id,
                "name": dept.name,
                "department_name": dept.name,
                "code": dept.code,
                "student_count": stu_cnt,
                "faculty_count": fac_cnt,
                "total_activities": stats.get("total_activities", 0),
                "approved_count": stats.get("approved_count", 0),
                "pending_count": stats.get("pending_count", 0),
                "flagged_count": stats.get("flagged_count", 0),
                "rejected_count": stats.get("rejected_count", 0),
                "total_points": stats.get("total_points", 0),
            }
        )

    return {
        "total_users": total_users,
        "total_students": total_students,
        "total_faculty": total_faculty,
        "total_departments": total_departments,
        "total_activities": total_activities,
        "total_submissions": total_activities,
        "approved_count": approved_count,
        "pending_count": pending_count,
        "flagged_count": flagged_count,
        "rejected_count": rejected_count,
        "total_points_awarded": total_points_awarded,
        "approval_rate": approval_rate,
        "anomaly_flags_count": anomaly_flags_count,
        "monthly_trends": monthly_trends,
        "category_distribution": category_distribution,
        "top_students": top_students,
        "department_breakdown": department_breakdown,
    }
