"""Reporting service for accreditation data export."""
import csv
import html
import json
import re
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import List, Optional, Tuple

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.models.activity import Activity, ActivityStatus
from app.models.department import Department
from app.models.user import User


ALLOWED_REPORT_FORMATS = {"pdf", "csv", "json"}


def get_reports_dir() -> Path:
    """Return resolved reports subdirectory inside settings.UPLOAD_DIR."""
    reports_dir = Path(settings.UPLOAD_DIR).resolve() / "reports"
    reports_dir.mkdir(parents=True, exist_ok=True)
    return reports_dir


def resolve_safe_report_path(filename: str) -> Path:
    """Strictly validate report filename against path-traversal attacks."""
    if not filename or not isinstance(filename, str):
        raise ValueError("Report filename is required")
    if "\x00" in filename or "/" in filename or "\\" in filename or ".." in filename:
        raise ValueError("Invalid report filename")
    if Path(filename).name != filename:
        raise ValueError("Invalid report filename")

    reports_dir = get_reports_dir()
    target = (reports_dir / filename).resolve()
    if not target.is_relative_to(reports_dir) or target.parent != reports_dir:
        raise ValueError("Invalid report path")
    return target


def parse_academic_year_bounds(academic_year: str) -> Tuple[date, date]:
    """Parse 'YYYY-YYYY' into (July 1 start_year, June 30 end_year) date objects."""
    try:
        parts = academic_year.strip().split("-")
        start_year = int(parts[0])
        end_year = int(parts[1]) if len(parts) > 1 else start_year + 1
        return date(start_year, 7, 1), date(end_year, 6, 30)
    except Exception:
        return date(2000, 1, 1), date(2100, 1, 1)


def _fetch_report_activities(
    db: Session, academic_year: str, department_id: Optional[int] = None
) -> Tuple[List[Activity], str]:
    start_date, end_date = parse_academic_year_bounds(academic_year)

    query = (
        db.query(Activity)
        .join(User, Activity.student_id == User.id)
        .options(joinedload(Activity.student).joinedload(User.department))
        .filter(
            Activity.status == ActivityStatus.APPROVED,
            Activity.activity_date >= start_date,
            Activity.activity_date <= end_date,
        )
    )

    dept_name = "All Departments"
    if department_id is not None:
        query = query.filter(User.department_id == department_id)
        dept = db.query(Department).filter(Department.id == department_id).first()
        if dept:
            dept_name = dept.name

    activities = query.order_by(Activity.activity_date.desc(), Activity.id.desc()).all()
    return activities, dept_name


def _serialize_activity_record(act: Activity) -> dict:
    student = act.student
    return {
        "activity_id": act.id,
        "student_id": act.student_id,
        "student_name": student.full_name if student else "Unknown",
        "enrollment_no": (student.enrollment_no or "") if student else "",
        "department_name": student.department.name if student and student.department else "",
        "title": act.title,
        "category": act.category.value,
        "level": act.level.value,
        "activity_date": str(act.activity_date),
        "organizer": act.organizer,
        "position_or_result": act.position_or_result or "",
        "points_awarded": int(act.points_awarded or 0),
    }


def get_report_preview(
    db: Session,
    academic_year: str,
    department_id: Optional[int] = None,
    report_type: str = "naac-5.3.1",
) -> dict:
    """Build live report preview metadata and records without writing a file."""
    activities, dept_name = _fetch_report_activities(db, academic_year, department_id)
    records = [_serialize_activity_record(act) for act in activities]
    total_points = sum(r["points_awarded"] for r in records)
    unique_students = len({r["student_id"] for r in records})

    return {
        "report_type": report_type,
        "academic_year": academic_year,
        "department_id": department_id,
        "department_name": dept_name,
        "total_records": len(records),
        "total_points": total_points,
        "unique_students": unique_students,
        "preview_records": records[:50],
    }


def generate_accreditation_report(
    db: Session,
    academic_year: str,
    department_id: Optional[int] = None,
    format: str = "pdf",
    report_type: str = "naac-5.3.1",
) -> dict:
    """Generate NAAC/NIRF style accreditation report (pdf, csv, or json) in UPLOAD_DIR/reports."""
    fmt = (format or "pdf").lower().strip()
    if fmt not in ALLOWED_REPORT_FORMATS:
        raise ValueError(f"Unsupported report format '{format}'. Allowed: pdf, csv, json")

    activities, dept_name = _fetch_report_activities(db, academic_year, department_id)
    records = [_serialize_activity_record(act) for act in activities]
    total_points = sum(r["points_awarded"] for r in records)
    unique_students = len({r["student_id"] for r in records})

    reports_dir = get_reports_dir()
    safe_type = re.sub(r"[^a-zA-Z0-9._-]+", "-", (report_type or "naac-5.3.1")).strip("-") or "report"
    safe_year = re.sub(r"[^0-9-]+", "", academic_year) or "all"
    now_utc = datetime.now(timezone.utc)
    ts = now_utc.strftime("%Y%m%dT%H%M%SZ")
    suffix = uuid.uuid4().hex[:6]
    filename = f"report_{safe_type}_{safe_year}_{department_id or 'all'}_{ts}_{suffix}.{fmt}"
    filepath = reports_dir / filename

    if fmt == "csv":
        with open(filepath, "w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow([
                "Student Name",
                "Enrollment No",
                "Department",
                "Activity Title",
                "Category",
                "Level",
                "Date",
                "Organizer",
                "Position/Result",
                "Points",
            ])
            for r in records:
                writer.writerow([
                    r["student_name"],
                    r["enrollment_no"],
                    r["department_name"],
                    r["title"],
                    r["category"],
                    r["level"],
                    r["activity_date"],
                    r["organizer"],
                    r["position_or_result"],
                    r["points_awarded"],
                ])
    elif fmt == "json":
        payload = {
            "report_type": report_type,
            "academic_year": academic_year,
            "department_id": department_id,
            "department_name": dept_name,
            "generated_at": now_utc.isoformat(),
            "summary": {
                "total_records": len(records),
                "total_points": total_points,
                "unique_students": unique_students,
            },
            "records": records,
        }
        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(payload, f, indent=2)
    else:
        doc = SimpleDocTemplate(str(filepath), pagesize=landscape(A4))
        styles = getSampleStyleSheet()
        safe_report_type = html.escape(str(report_type).upper())
        safe_academic_year = html.escape(str(academic_year))
        safe_dept_name = html.escape(str(dept_name))
        story = [
            Paragraph(f"verifiED Accreditation Report ({safe_report_type})", styles["Title"]),
            Paragraph(
                f"Academic Year: {safe_academic_year} | Department: {safe_dept_name} | "
                f"Records: {len(records)} | Total Points: {total_points} | Students: {unique_students}",
                styles["Normal"],
            ),
            Spacer(1, 14),
        ]

        data = [["Student Name", "Enrollment No", "Department", "Activity Title", "Category", "Level", "Date", "Points"]]
        if records:
            for r in records:
                data.append([
                    r["student_name"][:22],
                    r["enrollment_no"][:16],
                    r["department_name"][:20],
                    r["title"][:28],
                    r["category"],
                    r["level"],
                    r["activity_date"],
                    str(r["points_awarded"]),
                ])
        else:
            data.append(["No approved records found for the selected criteria", "-", "-", "-", "-", "-", "-", "0"])

        t = Table(data)
        t.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#581c87")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
                    ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("BOTTOMPADDING", (0, 0), (-1, 0), 10),
                    ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#faf5ff")),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d8b4fe")),
                ]
            )
        )
        story.append(t)
        doc.build(story)

    size_bytes = filepath.stat().st_size
    return {
        "filename": filename,
        "format": fmt,
        "report_type": report_type,
        "academic_year": academic_year,
        "department_id": department_id,
        "department_name": dept_name,
        "total_records": len(records),
        "total_points": total_points,
        "unique_students": unique_students,
        "size_bytes": size_bytes,
        "download_url": f"/api/v1/reports/download/{filename}",
        "generated_at": now_utc,
        "preview_records": records[:25],
    }


def list_generated_reports() -> List[dict]:
    """List generated reports in UPLOAD_DIR/reports sorted newest first."""
    reports_dir = get_reports_dir()
    items = []
    for entry in reports_dir.iterdir():
        if not entry.is_file():
            continue
        ext = entry.suffix.lower().lstrip(".")
        if ext not in ALLOWED_REPORT_FORMATS:
            continue
        stat = entry.stat()
        items.append(
            {
                "filename": entry.name,
                "format": ext,
                "size_bytes": stat.st_size,
                "created_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc),
                "download_url": f"/api/v1/reports/download/{entry.name}",
            }
        )
    items.sort(key=lambda x: x["created_at"], reverse=True)
    return items
