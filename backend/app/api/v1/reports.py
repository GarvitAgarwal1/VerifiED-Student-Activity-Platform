from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.deps import require_roles
from app.db.session import get_db
from app.models.department import Department
from app.models.user import User
from app.schemas.report import (
    ReportGenerateRequest,
    ReportGenerateResponse,
    ReportListResponse,
    ReportPreviewResponse,
)
from app.services.audit_service import log as audit_log
from app.services.report_service import (
    generate_accreditation_report,
    get_report_preview,
    list_generated_reports,
    resolve_safe_report_path,
)

router = APIRouter()

MEDIA_TYPES = {
    ".pdf": "application/pdf",
    ".csv": "text/csv; charset=utf-8",
    ".json": "application/json",
}


@router.post("/generate", response_model=ReportGenerateResponse)
def generate_report(
    payload: ReportGenerateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """Generate NAAC/NIRF accreditation report (PDF, CSV, or JSON) in UPLOAD_DIR/reports."""
    if payload.department_id is not None:
        dept = db.query(Department).filter(Department.id == payload.department_id).first()
        if not dept:
            raise HTTPException(status_code=404, detail="Department not found")

    try:
        result = generate_accreditation_report(
            db=db,
            academic_year=payload.academic_year,
            department_id=payload.department_id,
            format=payload.format,
            report_type=payload.report_type,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    audit_log(
        db,
        actor_id=current_user.id,
        action="REPORT_GENERATED",
        entity_type="REPORT",
        details={
            "filename": result["filename"],
            "format": result["format"],
            "report_type": result["report_type"],
            "academic_year": result["academic_year"],
            "department_id": result["department_id"],
            "total_records": result["total_records"],
        },
    )
    return result


@router.get("", response_model=ReportListResponse)
def list_reports(
    current_user: User = Depends(require_roles("admin")),
):
    """List previously generated accreditation reports (admin only)."""
    items = list_generated_reports()
    return {"items": items, "total": len(items)}


@router.get("/preview", response_model=ReportPreviewResponse)
def preview_report(
    academic_year: str = Query(..., pattern=r"^\d{4}-\d{4}$"),
    department_id: Optional[int] = None,
    report_type: str = "naac-5.3.1",
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    """Preview approved activity records matching report criteria (admin only)."""
    if department_id is not None:
        dept = db.query(Department).filter(Department.id == department_id).first()
        if not dept:
            raise HTTPException(status_code=404, detail="Department not found")

    return get_report_preview(
        db=db,
        academic_year=academic_year,
        department_id=department_id,
        report_type=report_type,
    )


@router.get("/download/{filename:path}")
def download_report(
    filename: str,
    current_user: User = Depends(require_roles("admin")),
):
    """Download a generated report file with strict path-traversal defense (admin only)."""
    try:
        target = resolve_safe_report_path(filename)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid report filename")

    if not target.is_file():
        raise HTTPException(status_code=404, detail="Report not found")

    media_type = MEDIA_TYPES.get(target.suffix.lower(), "application/octet-stream")
    return FileResponse(path=str(target), media_type=media_type, filename=target.name)
