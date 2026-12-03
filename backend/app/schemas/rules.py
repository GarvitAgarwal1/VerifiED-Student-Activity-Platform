import math
from pydantic import BaseModel, Field, field_validator
from typing import Dict, List, Optional
from app.models.activity import ActivityCategory


def _validate_non_negative_dict(d: Optional[Dict[str, float]], name: str) -> Optional[Dict[str, float]]:
    if d is None:
        return None
    for k, v in d.items():
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or v < 0:
            raise ValueError(f"{name}['{k}'] must be a finite non-negative number")
    return d


class ScoreRuleCreate(BaseModel):
    category: ActivityCategory
    base_points: int = Field(..., ge=0, le=1000)
    level_multiplier: Dict[str, float] = Field(
        default_factory=lambda: {"college": 1.0, "state": 1.5, "national": 2.0, "international": 3.0}
    )
    position_bonus: Dict[str, int] = Field(
        default_factory=lambda: {"winner": 5, "runner-up": 3, "participant": 0}
    )
    active: bool = True

    @field_validator("level_multiplier")
    @classmethod
    def check_level_multiplier(cls, v: Dict[str, float]) -> Dict[str, float]:
        return _validate_non_negative_dict(v, "level_multiplier")

    @field_validator("position_bonus")
    @classmethod
    def check_position_bonus(cls, v: Dict[str, int]) -> Dict[str, int]:
        _validate_non_negative_dict(v, "position_bonus")
        return {k: int(val) for k, val in v.items()}


class ScoreRuleUpdate(BaseModel):
    base_points: Optional[int] = Field(default=None, ge=0, le=1000)
    level_multiplier: Optional[Dict[str, float]] = None
    position_bonus: Optional[Dict[str, int]] = None
    active: Optional[bool] = None

    @field_validator("level_multiplier")
    @classmethod
    def check_level_multiplier(cls, v: Optional[Dict[str, float]]) -> Optional[Dict[str, float]]:
        return _validate_non_negative_dict(v, "level_multiplier")

    @field_validator("position_bonus")
    @classmethod
    def check_position_bonus(cls, v: Optional[Dict[str, int]]) -> Optional[Dict[str, int]]:
        if v is None:
            return None
        _validate_non_negative_dict(v, "position_bonus")
        return {k: int(val) for k, val in v.items()}


class ScoreRuleResponse(BaseModel):
    id: int
    category: str
    base_points: int
    level_multiplier: dict
    position_bonus: dict
    active: bool

    model_config = {"from_attributes": True}


class ScoreRuleListResponse(BaseModel):
    items: List[ScoreRuleResponse]
    total: int
