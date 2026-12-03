from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import Optional
from app.models.user import UserRole
from datetime import datetime


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class Token(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class TokenRefresh(BaseModel):
    refresh_token: str


class UserResponse(BaseModel):
    id: int
    full_name: str
    email: EmailStr
    role: UserRole
    department_id: Optional[int] = None
    department_name: Optional[str] = None
    enrollment_no: Optional[str] = None
    year: Optional[int] = None
    is_active: bool
    created_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=8, max_length=72)

    @field_validator("new_password")
    @classmethod
    def new_password_not_blank(cls, v: str) -> str:
        if "\x00" in v:
            raise ValueError("New password must not contain NUL bytes")
        if not v.strip():
            raise ValueError("New password must not be blank or whitespace-only")
        if len(v.encode("utf-8")) > 72:
            raise ValueError("New password must not exceed 72 bytes in UTF-8")
        return v


class MessageResponse(BaseModel):
    message: str
