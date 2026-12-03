from pydantic import BaseModel, Field, field_validator
from typing import Any, Dict, List, Literal, Optional
from datetime import datetime


class ReportGenerateRequest(BaseModel):
    academic_year: str = Field(..., pattern=r"^\d{4}-\d{4}$")
    department_id: Optional[int] = None
    format: Literal["pdf", "csv", "json"] = "pdf"
    report_type: str = Field(default="naac-5.3.1", min_length=2, max_length=64)

    @field_validator("report_type", mode="before")
    @classmethod
    def validate_report_type(cls, v: str) -> str:
        if not isinstance(v, str):
            raise ValueError("report_type must be a string")
        stripped = v.strip()
        if len(stripped) < 2:
            raise ValueError("report_type must be at least 2 non-whitespace characters")
        if len(stripped) > 64:
            raise ValueError("report_type must be at most 64 characters")
        return stripped


class ReportGenerateResponse(BaseModel):
    filename: str
    format: str
    report_type: str
    academic_year: str
    department_id: Optional[int] = None
    department_name: str
    total_records: int
    total_points: int
    unique_students: int
    size_bytes: int
    download_url: str
    generated_at: datetime
    preview_records: List[Dict[str, Any]] = Field(default_factory=list)


class ReportFileItem(BaseModel):
    filename: str
    format: str
    size_bytes: int
    created_at: datetime
    download_url: str


class ReportListResponse(BaseModel):
    items: List[ReportFileItem]
    total: int


class ReportPreviewResponse(BaseModel):
    report_type: str
    academic_year: str
    department_id: Optional[int] = None
    department_name: str
    total_records: int
    total_points: int
    unique_students: int
    preview_records: List[Dict[str, Any]] = Field(default_factory=list)
