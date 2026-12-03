from pydantic import BaseModel, Field, field_validator
from typing import List, Optional
from datetime import date, datetime
from app.models.activity import ActivityCategory, ActivityLevel


class EventUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = None
    department_id: Optional[int] = None
    event_date: Optional[date] = None
    level: Optional[ActivityLevel] = None
    category: Optional[ActivityCategory] = None
    is_active: Optional[bool] = None
    qr_expires_hours: Optional[int] = Field(default=None, ge=1, le=720)

    @field_validator("title", mode="before")
    @classmethod
    def validate_optional_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        if not isinstance(v, str):
            raise ValueError("title must be a string")
        stripped = v.strip()
        if len(stripped) < 2:
            raise ValueError("title must be at least 2 non-whitespace characters")
        if len(stripped) > 255:
            raise ValueError("title must be at most 255 characters")
        return stripped


class EventAttendeeItem(BaseModel):
    attendance_id: int
    student_id: int
    student_name: str
    email: str
    enrollment_no: Optional[str] = None
    department_name: Optional[str] = None
    year: Optional[int] = None
    checked_in_at: Optional[datetime] = None
    activity_id: Optional[int] = None
    activity_status: Optional[str] = None


class EventAttendeesResponse(BaseModel):
    event_id: int
    event_title: str
    items: List[EventAttendeeItem]
    total: int
