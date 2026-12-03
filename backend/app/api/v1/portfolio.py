import os
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.deps import require_roles
from app.db.session import get_db
from app.models.portfolio import Portfolio
from app.models.user import User
from app.schemas.activity import PortfolioResponse
from app.services.audit_service import log as audit_log
from app.services.portfolio_service import generate_portfolio_pdf

router = APIRouter()


@router.post("/generate", response_model=PortfolioResponse)
def generate_portfolio(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
):
    """Generate student portfolio PDF directly without blocking on Redis/Celery."""
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    base_url = str(request.base_url).rstrip("/")
    try:
        portfolio = generate_portfolio_pdf(db, current_user.id, base_url=base_url)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))

    portfolio.student_name = current_user.full_name
    portfolio.department_name = current_user.department_name

    audit_log(
        db,
        actor_id=current_user.id,
        action="PORTFOLIO_GENERATED",
        entity_type="PORTFOLIO",
        entity_id=portfolio.id,
        details={"version": portfolio.version, "file_path": portfolio.file_path},
    )
    return portfolio


@router.get("/mine", response_model=Optional[PortfolioResponse])
def get_my_portfolio(
    allow_missing: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("student")),
):
    """Get the current student's portfolio status and info."""
    portfolio = (
        db.query(Portfolio)
        .options(joinedload(Portfolio.student).joinedload(User.department))
        .filter(Portfolio.student_id == current_user.id)
        .first()
    )
    if not portfolio:
        if allow_missing:
            return None
        raise HTTPException(status_code=404, detail="No portfolio found. Generate one first.")

    portfolio.student_name = portfolio.student.full_name if portfolio.student else current_user.full_name
    portfolio.department_name = (
        portfolio.student.department_name if portfolio.student else current_user.department_name
    )
    return portfolio
