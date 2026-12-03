from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import Optional, List
from datetime import datetime


def _validate_password_policy(v: str) -> str:
    if "\x00" in v:
        raise ValueError("Password must not contain NUL bytes")
    if not v.strip():
        raise ValueError("Password must not be blank or whitespace-only")
    if len(v.encode("utf-8")) > 72:
        raise ValueError("Password must not exceed 72 bytes in UTF-8")
    return v


def _strip_non_blank(v: Optional[str], field_name: str, min_length: int, max_length: int) -> Optional[str]:
    if v is None:
        return None
    if not isinstance(v, str):
        raise ValueError(f"{field_name} must be a string")
    stripped = v.strip()
    if len(stripped) < min_length:
        raise ValueError(f"{field_name} must be at least {min_length} non-whitespace characters")
    if len(stripped) > max_length:
        raise ValueError(f"{field_name} must be at most {max_length} characters")
    return stripped


class UserCreate(BaseModel):
    """Admin creating student/faculty/admin users."""
    full_name: str = Field(..., min_length=2, max_length=200)
    email: EmailStr
    password: str = Field(..., min_length=8)
    role: str = Field(..., pattern="^(student|faculty|admin)$")
    department_id: Optional[int] = None
    enrollment_no: Optional[str] = None
    year: Optional[int] = Field(default=None, ge=1, le=6)

    @field_validator("full_name", mode="before")
    @classmethod
    def validate_full_name(cls, v: str) -> str:
        return _strip_non_blank(v, "full_name", 2, 200)

    @field_validator("password")
    @classmethod
    def password_policy(cls, v: str) -> str:
        return _validate_password_policy(v)


class UserUpdate(BaseModel):
    """Update user fields."""
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    email: Optional[EmailStr] = None
    role: Optional[str] = Field(default=None, pattern="^(student|faculty|admin)$")
    department_id: Optional[int] = None
    enrollment_no: Optional[str] = None
    year: Optional[int] = Field(default=None, ge=1, le=6)
    is_active: Optional[bool] = None
    password: Optional[str] = Field(default=None, min_length=8)

    @field_validator("full_name", mode="before")
    @classmethod
    def validate_optional_full_name(cls, v: Optional[str]) -> Optional[str]:
        return _strip_non_blank(v, "full_name", 2, 200)

    @field_validator("password")
    @classmethod
    def optional_password_policy(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _validate_password_policy(v)


class UserResponse(BaseModel):
    id: int
    full_name: str
    email: str
    role: str
    department_id: Optional[int] = None
    enrollment_no: Optional[str] = None
    year: Optional[int] = None
    is_active: bool
    created_at: Optional[datetime] = None
    department_name: Optional[str] = None

    model_config = {"from_attributes": True}


class UserListResponse(BaseModel):
    items: List[UserResponse]
    total: int
    page: int
    page_size: int


class UserImportError(BaseModel):
    row: int
    email: Optional[str] = None
    error: str


class UserImportResponse(BaseModel):
    created: int
    skipped: int
    total_rows: int
    errors: List[UserImportError] = Field(default_factory=list)
    created_ids: List[int] = Field(default_factory=list)


class StudentRosterItem(BaseModel):
    id: int
    full_name: str
    email: str
    enrollment_no: Optional[str] = None
    year: Optional[int] = None
    department_id: Optional[int] = None
    department_name: Optional[str] = None
    is_active: bool = True
    total_activities: int = 0
    approved_activities: int = 0
    pending_activities: int = 0
    total_points: int = 0


class StudentRosterResponse(BaseModel):
    items: List[StudentRosterItem]
    total: int
    page: int
    page_size: int
