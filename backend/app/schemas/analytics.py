from pydantic import BaseModel, Field
from typing import List, Optional


class MonthlyTrendItem(BaseModel):
    month: str
    total: int
    approved: int
    rejected: int
    pending: int
    flagged: int


class CategoryDistributionItem(BaseModel):
    category: str
    count: int
    approved_count: int
    points: int


class TopStudentItem(BaseModel):
    id: int
    full_name: str
    enrollment_no: Optional[str] = None
    department_name: Optional[str] = None
    total_points: int
    approved_count: int


class DepartmentBreakdownItem(BaseModel):
    id: int
    department_id: int
    name: str
    department_name: str
    code: str
    student_count: int
    faculty_count: int
    total_activities: int
    approved_count: int
    pending_count: int
    flagged_count: int
    rejected_count: int
    total_points: int


class AnalyticsOverviewResponse(BaseModel):
    total_users: int
    total_students: int
    total_faculty: int
    total_departments: int
    total_activities: int
    total_submissions: int
    approved_count: int
    pending_count: int
    flagged_count: int
    rejected_count: int
    total_points_awarded: int
    approval_rate: float
    anomaly_flags_count: int
    monthly_trends: List[MonthlyTrendItem] = Field(default_factory=list)
    category_distribution: List[CategoryDistributionItem] = Field(default_factory=list)
    top_students: List[TopStudentItem] = Field(default_factory=list)
    department_breakdown: List[DepartmentBreakdownItem] = Field(default_factory=list)
