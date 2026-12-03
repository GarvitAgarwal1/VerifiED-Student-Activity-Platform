from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_active_user, require_roles
from app.db.session import get_db
from app.models.score_rule import ScoreRule
from app.models.user import User
from app.schemas.rules import (
    ScoreRuleCreate,
    ScoreRuleListResponse,
    ScoreRuleResponse,
    ScoreRuleUpdate,
)
from app.services.audit_service import log as audit_log
from app.services.scoring_service import validate_rule_values

router = APIRouter()


@router.get("", response_model=ScoreRuleListResponse)
def list_rules(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """List all scoring rules (authenticated users)."""
    rules = db.query(ScoreRule).order_by(ScoreRule.id.asc()).all()
    return {"items": rules, "total": len(rules)}


@router.post("", response_model=ScoreRuleResponse, status_code=status.HTTP_201_CREATED)
def create_rule(
    rule_in: ScoreRuleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """Create a new category scoring rule (admin only)."""
    existing = db.query(ScoreRule).filter(ScoreRule.category == rule_in.category).first()
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"Scoring rule for category '{rule_in.category.value}' already exists",
        )

    try:
        validate_rule_values(
            base_points=rule_in.base_points,
            level_multiplier=rule_in.level_multiplier,
            position_bonus=rule_in.position_bonus,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    rule = ScoreRule(
        category=rule_in.category,
        base_points=rule_in.base_points,
        level_multiplier=rule_in.level_multiplier,
        position_bonus=rule_in.position_bonus,
        active=rule_in.active,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)

    audit_log(
        db,
        actor_id=current_user.id,
        action="SCORING_RULE_CREATED",
        entity_type="SCORE_RULE",
        entity_id=rule.id,
        details={"category": rule.category.value, "base_points": rule.base_points},
    )
    return rule


def _apply_rule_update(rule_id: int, rule_in: ScoreRuleUpdate, db: Session, current_user: User) -> ScoreRule:
    rule = db.query(ScoreRule).filter(ScoreRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Scoring rule not found")

    try:
        validate_rule_values(
            base_points=rule_in.base_points,
            level_multiplier=rule_in.level_multiplier,
            position_bonus=rule_in.position_bonus,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    if rule_in.base_points is not None:
        rule.base_points = rule_in.base_points
    if rule_in.level_multiplier is not None:
        rule.level_multiplier = rule_in.level_multiplier
    if rule_in.position_bonus is not None:
        rule.position_bonus = rule_in.position_bonus
    if rule_in.active is not None:
        rule.active = rule_in.active

    db.commit()
    db.refresh(rule)

    audit_log(
        db,
        actor_id=current_user.id,
        action="SCORING_RULE_UPDATED",
        entity_type="SCORE_RULE",
        entity_id=rule.id,
        details={
            "category": rule.category.value,
            "base_points": rule.base_points,
            "active": rule.active,
        },
    )
    return rule


@router.put("/{rule_id}", response_model=ScoreRuleResponse)
def update_rule(
    rule_id: int,
    rule_in: ScoreRuleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """Update a scoring rule (admin only)."""
    return _apply_rule_update(rule_id, rule_in, db, current_user)


@router.patch("/{rule_id}", response_model=ScoreRuleResponse)
def patch_rule(
    rule_id: int,
    rule_in: ScoreRuleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """Partially update a scoring rule (admin only)."""
    return _apply_rule_update(rule_id, rule_in, db, current_user)
