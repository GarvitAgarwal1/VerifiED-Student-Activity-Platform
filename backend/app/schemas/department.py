from pydantic import BaseModel, Field, field_validator
from typing import List, Optional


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


class DepartmentCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    code: str = Field(..., min_length=2, max_length=20)

    @field_validator("name", mode="before")
    @classmethod
    def validate_name(cls, v: str) -> str:
        return _strip_non_blank(v, "name", 2, 100)

    @field_validator("code", mode="before")
    @classmethod
    def validate_code(cls, v: str) -> str:
        return _strip_non_blank(v, "code", 2, 20)


class DepartmentUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    code: Optional[str] = Field(default=None, min_length=2, max_length=20)

    @field_validator("name", mode="before")
    @classmethod
    def validate_optional_name(cls, v: Optional[str]) -> Optional[str]:
        return _strip_non_blank(v, "name", 2, 100)

    @field_validator("code", mode="before")
    @classmethod
    def validate_optional_code(cls, v: Optional[str]) -> Optional[str]:
        return _strip_non_blank(v, "code", 2, 20)


class DepartmentResponse(BaseModel):
    id: int
    name: str
    code: str
    student_count: int = 0
    faculty_count: int = 0
    activity_count: int = 0

    model_config = {"from_attributes": True}


class DepartmentListResponse(BaseModel):
    items: List[DepartmentResponse]
    total: int
