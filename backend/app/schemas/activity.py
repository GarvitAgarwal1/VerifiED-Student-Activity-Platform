from pydantic import BaseModel, Field, field_validator, model_validator
from typing import Any, Dict, Optional, List
from datetime import date, datetime
from app.models.activity import ActivityCategory, ActivityLevel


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


class ActivityCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=255)
    category: str
    level: str
    activity_date: date
    organizer: str = Field(..., min_length=2, max_length=255)
    description: Optional[str] = None
    position_or_result: Optional[str] = None

    @field_validator("title", mode="before")
    @classmethod
    def validate_title(cls, v: str) -> str:
        return _strip_non_blank(v, "title", 2, 255)

    @field_validator("organizer", mode="before")
    @classmethod
    def validate_organizer(cls, v: str) -> str:
        return _strip_non_blank(v, "organizer", 2, 255)


class ActivityUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    category: Optional[ActivityCategory] = None
    level: Optional[ActivityLevel] = None
    activity_date: Optional[date] = None
    organizer: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = None
    position_or_result: Optional[str] = None

    @field_validator("title", mode="before")
    @classmethod
    def validate_optional_title(cls, v: Optional[str]) -> Optional[str]:
        return _strip_non_blank(v, "title", 2, 255)

    @field_validator("organizer", mode="before")
    @classmethod
    def validate_optional_organizer(cls, v: Optional[str]) -> Optional[str]:
        return _strip_non_blank(v, "organizer", 2, 255)


class ActivitySummaryResponse(BaseModel):
    total_points: int
    total_approved_points: int
    target_points: int = 100
    progress_percent: float
    total_activities: int
    department_rank: Optional[int] = None
    department_students_count: int = 0
    counts_by_status: Dict[str, int]
    points_by_category: Dict[str, int]
    counts_by_category: Dict[str, int]
    counts_by_level: Dict[str, int]


class OCRResultResponse(BaseModel):
    id: int
    extracted_text: Optional[str] = None
    extracted_name: Optional[str] = None
    extracted_event: Optional[str] = None
    extracted_date: Optional[str] = None
    match_score_name: Optional[float] = None
    match_score_event: Optional[float] = None
    match_score_date: Optional[float] = None
    overall_confidence: Optional[float] = None
    mismatch_flags: Optional[list] = None
    error_message: Optional[str] = None
    status: str
    processed_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class AnomalyFlagResponse(BaseModel):
    id: int
    rule_code: str
    severity: str
    message: str
    created_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class VerificationResponse(BaseModel):
    id: int
    verifier_id: int
    verifier_name: Optional[str] = None
    decision: str
    remarks: Optional[str] = None
    decided_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class ActivityResponse(BaseModel):
    id: int
    student_id: int
    student_name: Optional[str] = None
    department_name: Optional[str] = None
    title: str
    category: str
    level: str
    activity_date: date
    organizer: str
    description: Optional[str] = None
    position_or_result: Optional[str] = None
    proof_file_path: Optional[str] = None
    proof_mime_type: Optional[str] = None
    status: str
    points_awarded: Optional[int] = None
    event_id: Optional[int] = None
    source: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    ocr_result: Optional[OCRResultResponse] = None
    ocr_status: Optional[str] = None
    ocr_confidence: Optional[float] = None
    anomaly_flags: Optional[List[AnomalyFlagResponse]] = None
    verifications: Optional[List[VerificationResponse]] = None

    model_config = {"from_attributes": True}

    @model_validator(mode="after")
    def _sync_ocr_summary_fields(self) -> "ActivityResponse":
        if self.ocr_result is not None:
            if self.ocr_status is None:
                self.ocr_status = self.ocr_result.status
            if self.ocr_confidence is None:
                self.ocr_confidence = self.ocr_result.overall_confidence
        elif self.ocr_status is None:
            self.ocr_status = "pending"
        return self


class ActivityListResponse(BaseModel):
    items: List[ActivityResponse]
    total: int
    page: int
    page_size: int


class VerificationDecisionRequest(BaseModel):
    decision: str = Field(..., pattern="^(APPROVED|REJECTED)$")
    remarks: Optional[str] = None


class BulkApproveRequest(BaseModel):
    activity_ids: List[int]


class BulkDecisionRequest(BaseModel):
    activity_ids: List[int] = Field(..., min_length=1, max_length=100)
    decision: str = Field(default="APPROVED", pattern="^(APPROVED|REJECTED)$")
    remarks: Optional[str] = None


class BulkDecisionResponse(BaseModel):
    processed: int
    succeeded: List[int]
    failed: List[Dict[str, Any]]


class EventCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=255)
    description: Optional[str] = None
    department_id: Optional[int] = None
    event_date: date
    level: ActivityLevel
    category: ActivityCategory
    qr_expires_hours: Optional[int] = Field(default=24, ge=1, le=720)

    @field_validator("title", mode="before")
    @classmethod
    def validate_title(cls, v: str) -> str:
        return _strip_non_blank(v, "title", 2, 255)


class EventResponse(BaseModel):
    id: int
    title: str
    description: Optional[str] = None
    organizer_id: int
    organizer_name: Optional[str] = None
    department_id: Optional[int] = None
    department_name: Optional[str] = None
    event_date: date
    level: str
    category: str
    qr_token: Optional[str] = None
    qr_expires_at: Optional[datetime] = None
    is_active: bool
    created_at: Optional[datetime] = None
    attendee_count: Optional[int] = 0

    model_config = {"from_attributes": True}


class EventListResponse(BaseModel):
    items: List[EventResponse]
    total: int


class CheckinRequest(BaseModel):
    qr_token: str


class ScoreRuleResponse(BaseModel):
    id: int
    category: str
    base_points: int
    level_multiplier: dict
    position_bonus: dict
    active: bool

    model_config = {"from_attributes": True}


class ScoreRuleUpdate(BaseModel):
    base_points: Optional[int] = None
    level_multiplier: Optional[dict] = None
    position_bonus: Optional[dict] = None
    active: Optional[bool] = None


class AuditLogResponse(BaseModel):
    id: int
    actor_id: Optional[int] = None
    actor_name: Optional[str] = None
    actor_email: Optional[str] = None
    action: str
    entity_type: str
    entity_id: Optional[int] = None
    details: Optional[dict] = None
    ip_address: Optional[str] = None
    created_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class AuditLogListResponse(BaseModel):
    items: List[AuditLogResponse]
    total: int
    page: int
    page_size: int


class PortfolioResponse(BaseModel):
    id: int
    student_id: int
    verification_token: str
    file_path: Optional[str] = None
    pdf_file_path: Optional[str] = None
    pdf_url: Optional[str] = None
    verify_url: Optional[str] = None
    student_name: Optional[str] = None
    department_name: Optional[str] = None
    generated_at: Optional[datetime] = None
    version: int
    status: Optional[str] = "ready"

    model_config = {"from_attributes": True}

    @model_validator(mode="after")
    def _populate_urls(self) -> "PortfolioResponse":
        if self.file_path:
            if self.pdf_file_path is None:
                self.pdf_file_path = self.file_path
            if self.pdf_url is None:
                self.pdf_url = f"/api/v1/uploads/{self.file_path}"
        if self.verification_token and self.verify_url is None:
            self.verify_url = f"/verify/{self.verification_token}"
        return self


class ReportRequest(BaseModel):
    academic_year: str = Field(..., pattern="^\\d{4}-\\d{4}$")
    department_id: Optional[int] = None
    format: str = Field(default="pdf", pattern="^(csv|pdf|json)$")


class PublicVerifyResponse(BaseModel):
    valid: bool = True
    verification_token: Optional[str] = None
    version: int = 1
    student_name: str
    department: Optional[str] = None
    department_name: Optional[str] = None
    enrollment_no: Optional[str] = None
    year: Optional[int] = None
    total_points: int
    approved_count: int = 0
    verified_activities: List[dict] = Field(default_factory=list)
    activities: List[dict]
    category_breakdown: Dict[str, Any] = Field(default_factory=dict)
    file_path: Optional[str] = None
    pdf_url: Optional[str] = None
    generated_at: Optional[datetime] = None
    authenticity: str = "VERIFIED"
