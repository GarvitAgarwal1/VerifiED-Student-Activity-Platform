import io
import json
import os
import sqlite3
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi import BackgroundTasks
from reportlab.pdfgen import canvas

from app.core.config import settings
from app.core.security import hash_password, verify_password
from app.models.activity import Activity, ActivityCategory, ActivityLevel, ActivityStatus
from app.models.anomaly_flag import AnomalyFlag, AnomalySeverity
from app.models.audit_log import AuditLog
from app.models.department import Department
from app.models.event import Event
from app.models.ocr_result import OCRResult, OCRStatus
from app.models.score_rule import ScoreRule
from app.models.user import User, UserRole
from app.models.verification import Verification, VerificationDecision
from app.services import ocr_service
from app.services.ocr_service import extract_dates_from_text, process_certificate
from app.tasks.background_tasks import process_activity_proof
from tests.conftest import get_auth_headers


def _make_pdf_bytes(*lines: str) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    y = 750
    for line in lines:
        c.drawString(72, y, line)
        y -= 28
    c.save()
    return buf.getvalue()


def _create_user_row(
    db,
    *,
    full_name: str,
    email: str,
    password: str = "Pass@1234",
    role: UserRole = UserRole.student,
    department_id: int | None = 1,
    enrollment_no: str | None = None,
    year: int | None = 2,
) -> User:
    user = User(
        full_name=full_name,
        email=email,
        password_hash=hash_password(password),
        role=role,
        department_id=department_id,
        enrollment_no=enrollment_no,
        year=year,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def test_admin_analytics_overview_and_all_departments(
    client, seeded_db, admin_headers, faculty_headers, student_headers
):
    assert client.get("/api/v1/analytics/overview").status_code == 401
    assert client.get("/api/v1/analytics/overview", headers=student_headers).status_code == 403
    assert client.get("/api/v1/analytics/overview", headers=faculty_headers).status_code == 200

    # Empty baseline: all 10 departments present and zero-filled
    empty_resp = client.get("/api/v1/analytics/overview", headers=admin_headers)
    assert empty_resp.status_code == 200
    empty_data = empty_resp.json()
    assert empty_data["total_users"] == 3
    assert empty_data["total_students"] == 1
    assert empty_data["total_faculty"] == 1
    assert empty_data["total_departments"] == 10
    assert empty_data["total_activities"] == 0
    assert empty_data["total_submissions"] == 0
    assert empty_data["approval_rate"] == 0.0
    assert len(empty_data["department_breakdown"]) == 10
    assert [d["id"] for d in empty_data["department_breakdown"]] == list(range(1, 11))
    assert all(d["total_activities"] == 0 and d["total_points"] == 0 for d in empty_data["department_breakdown"])

    # Populate activities across students & departments
    student1 = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    student2 = _create_user_row(
        seeded_db,
        full_name="Student Two",
        email="student2@demo.com",
        role=UserRole.student,
        department_id=5,
        enrollment_no="ENR002",
        year=3,
    )

    acts = [
        Activity(
            student_id=student1.id,
            title="Hackathon A",
            category=ActivityCategory.hackathon,
            level=ActivityLevel.national,
            activity_date=date(2026, 1, 15),
            organizer="IEEE",
            status=ActivityStatus.APPROVED,
            points_awarded=20,
        ),
        Activity(
            student_id=student1.id,
            title="Workshop B",
            category=ActivityCategory.workshop,
            level=ActivityLevel.college,
            activity_date=date(2026, 1, 20),
            organizer="CSI",
            status=ActivityStatus.PENDING,
        ),
        Activity(
            student_id=student2.id,
            title="Paper C",
            category=ActivityCategory.publication,
            level=ActivityLevel.international,
            activity_date=date(2026, 2, 10),
            organizer="ACM",
            status=ActivityStatus.APPROVED,
            points_awarded=45,
        ),
        Activity(
            student_id=student2.id,
            title="Sports D",
            category=ActivityCategory.sports,
            level=ActivityLevel.state,
            activity_date=date(2026, 2, 15),
            organizer="Univ",
            status=ActivityStatus.FLAGGED,
        ),
        Activity(
            student_id=student1.id,
            title="Other E",
            category=ActivityCategory.other,
            level=ActivityLevel.college,
            activity_date=date(2026, 2, 25),
            organizer="Club",
            status=ActivityStatus.REJECTED,
        ),
    ]
    seeded_db.add_all(acts)
    seeded_db.flush()
    seeded_db.add(
        AnomalyFlag(
            activity_id=acts[3].id,
            rule_code="FUTURE_DATE",
            severity=AnomalySeverity.high,
            message="Flagged",
        )
    )
    seeded_db.commit()

    resp = client.get("/api/v1/analytics/overview", headers=admin_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_users"] == 4
    assert data["total_students"] == 2
    assert data["total_activities"] == 5
    assert data["total_submissions"] == 5
    assert data["approved_count"] == 2
    assert data["pending_count"] == 1
    assert data["flagged_count"] == 1
    assert data["rejected_count"] == 1
    assert data["total_points_awarded"] == 65
    assert data["approval_rate"] == 40.0
    assert data["anomaly_flags_count"] == 1
    assert len(data["monthly_trends"]) == 2
    assert data["monthly_trends"][0]["month"] == "2026-01"
    assert data["top_students"][0]["full_name"] == "Student Two"
    assert data["top_students"][0]["total_points"] == 45

    dept_map = {d["id"]: d for d in data["department_breakdown"]}
    assert dept_map[1]["total_activities"] == 3
    assert dept_map[1]["total_points"] == 20
    assert dept_map[5]["total_activities"] == 2
    assert dept_map[5]["total_points"] == 45
    assert dept_map[2]["total_activities"] == 0


def test_admin_scoring_rules_crud_and_calculation(
    client, seeded_db, admin_headers, faculty_headers, student_headers
):
    assert client.get("/api/v1/rules").status_code == 401
    stu_get = client.get("/api/v1/rules", headers=student_headers)
    assert stu_get.status_code == 200
    assert stu_get.json()["total"] == 11

    assert (
        client.post(
            "/api/v1/rules",
            headers=faculty_headers,
            json={"category": "hackathon", "base_points": 50},
        ).status_code
        == 403
    )

    # Duplicate category rejected
    dup_resp = client.post(
        "/api/v1/rules",
        headers=admin_headers,
        json={"category": "hackathon", "base_points": 20},
    )
    assert dup_resp.status_code == 400

    # Negative values rejected
    neg_resp = client.post(
        "/api/v1/rules",
        headers=admin_headers,
        json={"category": "hackathon", "base_points": -5},
    )
    assert neg_resp.status_code == 422

    # Remove one rule to verify POST creation + audit log
    workshop_rule = seeded_db.query(ScoreRule).filter(ScoreRule.category == ActivityCategory.workshop).first()
    seeded_db.delete(workshop_rule)
    seeded_db.commit()

    create_resp = client.post(
        "/api/v1/rules",
        headers=admin_headers,
        json={
            "category": "workshop",
            "base_points": 7,
            "level_multiplier": {"college": 1.0, "state": 2.0, "national": 3.0, "international": 4.0},
            "position_bonus": {"winner": 10, "runner-up": 5, "participant": 0},
            "active": True,
        },
    )
    assert create_resp.status_code == 201
    created_rule = create_resp.json()
    assert created_rule["base_points"] == 7

    # Update via PUT
    put_resp = client.put(
        f"/api/v1/rules/{created_rule['id']}",
        headers=admin_headers,
        json={"base_points": 12, "level_multiplier": {"college": 1.5, "national": 2.5}},
    )
    assert put_resp.status_code == 200
    assert put_resp.json()["base_points"] == 12

    # Approve a workshop activity and confirm updated rule points are used (12 * 2.5 + 10 = 40)
    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    act = Activity(
        student_id=student.id,
        title="AI Workshop",
        category=ActivityCategory.workshop,
        level=ActivityLevel.national,
        activity_date=date(2026, 3, 10),
        organizer="IEEE",
        position_or_result="winner",
        status=ActivityStatus.PENDING,
    )
    seeded_db.add(act)
    seeded_db.commit()

    dec_resp = client.post(
        f"/api/v1/verification/{act.id}/decision",
        headers=faculty_headers,
        json={"decision": "APPROVED", "remarks": "Verified"},
    )
    assert dec_resp.status_code == 200
    assert dec_resp.json()["points_awarded"] == 40

    audit_actions = {a.action for a in seeded_db.query(AuditLog).all()}
    assert "SCORING_RULE_CREATED" in audit_actions
    assert "SCORING_RULE_UPDATED" in audit_actions


def test_admin_audit_logs_filtering_pagination_and_append_only(
    client, seeded_db, admin_headers, faculty_headers, student_headers
):
    assert client.get("/api/v1/audit-logs", headers=student_headers).status_code == 403
    assert client.get("/api/v1/audit-logs", headers=faculty_headers).status_code == 403

    admin = seeded_db.query(User).filter(User.email == "admin@demo.com").first()
    faculty = seeded_db.query(User).filter(User.email == "faculty1@demo.com").first()
    seeded_db.add_all(
        [
            AuditLog(actor_id=admin.id, action="USER_CREATED", entity_type="USER", entity_id=99),
            AuditLog(actor_id=faculty.id, action="ACTIVITY_APPROVED", entity_type="ACTIVITY", entity_id=12),
            AuditLog(actor_id=None, action="SYSTEM_BOOT", entity_type="SYSTEM", entity_id=None),
        ]
    )
    seeded_db.commit()

    all_resp = client.get("/api/v1/audit-logs?page=1&page_size=2", headers=admin_headers)
    assert all_resp.status_code == 200
    data = all_resp.json()
    assert data["total"] == 3
    assert len(data["items"]) == 2

    filtered = client.get(
        "/api/v1/audit-logs?action=ACTIVITY_APPROVED&entity_type=ACTIVITY&search=Faculty",
        headers=admin_headers,
    )
    assert filtered.status_code == 200
    f_items = filtered.json()["items"]
    assert len(f_items) == 1
    assert f_items[0]["actor_name"] == "Faculty One"
    assert f_items[0]["actor_email"] == "faculty1@demo.com"

    # Append-only verification
    assert client.post("/api/v1/audit-logs", headers=admin_headers, json={}).status_code == 405
    assert client.put("/api/v1/audit-logs/1", headers=admin_headers, json={}).status_code in (404, 405)
    assert client.patch("/api/v1/audit-logs/1", headers=admin_headers, json={}).status_code in (404, 405)
    assert client.delete("/api/v1/audit-logs/1", headers=admin_headers).status_code in (404, 405)


def test_admin_reports_generation_listing_download_preview_and_traversal_defense(
    client, seeded_db, admin_headers, faculty_headers, student_headers
):
    assert client.post("/api/v1/reports/generate", headers=student_headers, json={"academic_year": "2025-2026"}).status_code == 403
    assert client.get("/api/v1/reports", headers=faculty_headers).status_code == 403

    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    seeded_db.add(
        Activity(
            student_id=student.id,
            title="NAAC Symposium",
            category=ActivityCategory.technical,
            level=ActivityLevel.national,
            activity_date=date(2026, 2, 14),
            organizer="IEEE",
            status=ActivityStatus.APPROVED,
            points_awarded=16,
        )
    )
    seeded_db.commit()

    preview = client.get(
        "/api/v1/reports/preview?academic_year=2025-2026&department_id=1",
        headers=admin_headers,
    )
    assert preview.status_code == 200
    assert preview.json()["total_records"] == 1
    assert preview.json()["total_points"] == 16

    for fmt in ("pdf", "csv", "json"):
        gen = client.post(
            "/api/v1/reports/generate",
            headers=admin_headers,
            json={
                "academic_year": "2025-2026",
                "department_id": 1,
                "format": fmt,
                "report_type": "naac-5.3.1",
            },
        )
        assert gen.status_code == 200, gen.text
        meta = gen.json()
        assert meta["format"] == fmt
        assert meta["total_records"] == 1
        assert meta["total_points"] == 16

        dl = client.get(meta["download_url"], headers=admin_headers)
        assert dl.status_code == 200
        if fmt == "pdf":
            assert dl.content.startswith(b"%PDF-")
        elif fmt == "csv":
            assert "NAAC Symposium" in dl.text
        else:
            parsed = json.loads(dl.text)
            assert parsed["summary"]["total_records"] == 1

    listed = client.get("/api/v1/reports", headers=admin_headers)
    assert listed.status_code == 200
    assert listed.json()["total"] == 3

    reports_dir = Path(settings.UPLOAD_DIR).resolve() / "reports"
    assert reports_dir.is_dir()
    assert len(list(reports_dir.iterdir())) == 3

    # Path traversal defense
    for bad_name in ("..%2Fsecret.txt", "..%5Csecret.txt", "sub/file.pdf", "foo%00.pdf"):
        resp = client.get(f"/api/v1/reports/download/{bad_name}", headers=admin_headers)
        assert resp.status_code in (400, 404), f"Traversal attempt {bad_name} returned {resp.status_code}"

    assert client.get("/api/v1/reports/download/does_not_exist.pdf", headers=admin_headers).status_code == 404


def test_admin_user_management_crud_guards_and_csv_import(
    client, seeded_db, admin_headers
):
    # List with joinedload department_name & search
    listed = client.get("/api/v1/users?search=Student&department_id=1", headers=admin_headers)
    assert listed.status_code == 200
    assert listed.json()["total"] == 1
    assert listed.json()["items"][0]["department_name"] == "Computer Science"

    # Bad department_id -> 400 (not 500)
    bad_dept = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "full_name": "Bad Dept",
            "email": "baddept@college.edu",
            "password": "Password@123",
            "role": "student",
            "department_id": 9999,
        },
    )
    assert bad_dept.status_code == 400

    # Duplicate enrollment_no -> 400
    dup_enr = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "full_name": "Dup Enr",
            "email": "dupenr@college.edu",
            "password": "Password@123",
            "role": "student",
            "department_id": 1,
            "enrollment_no": "ENR001",
        },
    )
    assert dup_enr.status_code == 400

    # Create + PATCH + password reset
    created = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "full_name": "Temp Student",
            "email": "tempstu@college.edu",
            "password": "Password@123",
            "role": "student",
            "department_id": 5,
            "enrollment_no": "ENR500",
            "year": 2,
        },
    )
    assert created.status_code == 200
    uid = created.json()["id"]

    patched = client.patch(
        f"/api/v1/users/{uid}",
        headers=admin_headers,
        json={
            "full_name": "Updated Student",
            "department_id": 6,
            "year": 4,
            "password": "NewPassword@456",
        },
    )
    assert patched.status_code == 200
    assert patched.json()["department_name"] == "Civil Engineering"
    assert patched.json()["year"] == 4
    get_auth_headers(client, "tempstu@college.edu", "NewPassword@456")

    # Admin self-deactivate / self-demote / self-delete guards
    admin = seeded_db.query(User).filter(User.email == "admin@demo.com").first()
    assert client.patch(f"/api/v1/users/{admin.id}", headers=admin_headers, json={"is_active": False}).status_code == 400
    assert client.patch(f"/api/v1/users/{admin.id}", headers=admin_headers, json={"role": "faculty"}).status_code == 400
    assert client.delete(f"/api/v1/users/{admin.id}", headers=admin_headers).status_code == 400

    # FK RESTRICT guard (409) when faculty owns an Event
    faculty = seeded_db.query(User).filter(User.email == "faculty1@demo.com").first()
    seeded_db.add(
        Event(
            title="Dept Seminar",
            organizer_id=faculty.id,
            department_id=1,
            event_date=date(2026, 4, 1),
            level=ActivityLevel.college,
            category=ActivityCategory.workshop,
            qr_token="restrict-check-qr",
        )
    )
    seeded_db.commit()
    assert client.delete(f"/api/v1/users/{faculty.id}", headers=admin_headers).status_code == 409

    # Delete unreferenced user
    assert client.delete(f"/api/v1/users/{uid}", headers=admin_headers).status_code == 200

    # RFC-4180 CSV bulk import with quoted comma & mixed valid/invalid rows
    csv_body = (
        'email,full_name,role,department_code,enrollment_no,year,password\n'
        'imp1@college.edu,"Doe, Jane",student,CSE-AIDS,ENR701,2,ImportPass@123\n'
        'student1@demo.com,"Dup User",student,CSE,ENR702,1,ImportPass@123\n'
        'imp2@college.edu,"Bad Dept",student,UNKNOWN,ENR703,1,ImportPass@123\n'
        'imp3@college.edu,"Valid Faculty",faculty,ECE,, ,ImportPass@456\n'
    ).encode("utf-8")

    imp_resp = client.post(
        "/api/v1/users/import",
        headers=admin_headers,
        files={"file": ("users.csv", csv_body, "text/csv")},
    )
    assert imp_resp.status_code == 200, imp_resp.text
    imp_data = imp_resp.json()
    assert imp_data["created"] == 2
    assert imp_data["skipped"] == 2
    assert imp_data["total_rows"] == 4
    assert len(imp_data["errors"]) == 2
    assert len(imp_data["created_ids"]) == 2
    get_auth_headers(client, "imp1@college.edu", "ImportPass@123")


def test_admin_department_counts_update_and_delete_guard(
    client, seeded_db, admin_headers
):
    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    seeded_db.add(
        Activity(
            student_id=student.id,
            title="Dept Count Activity",
            category=ActivityCategory.technical,
            level=ActivityLevel.college,
            activity_date=date(2026, 2, 1),
            organizer="CSI",
            status=ActivityStatus.APPROVED,
            points_awarded=8,
        )
    )
    seeded_db.commit()

    depts_resp = client.get("/api/v1/departments")
    assert depts_resp.status_code == 200
    depts = {d["id"]: d for d in depts_resp.json()["items"]}
    assert depts[1]["student_count"] == 1
    assert depts[1]["faculty_count"] == 1
    assert depts[1]["activity_count"] == 1

    # Duplicate code -> 400
    assert (
        client.post(
            "/api/v1/departments",
            headers=admin_headers,
            json={"name": "Unique Name Dept", "code": "cse"},
        ).status_code
        == 400
    )

    # Create -> Update -> Delete empty dept
    created = client.post(
        "/api/v1/departments",
        headers=admin_headers,
        json={"name": "Robotics Engineering", "code": "re"},
    )
    assert created.status_code == 200
    dept_id = created.json()["id"]
    assert created.json()["code"] == "RE"

    patched = client.patch(
        f"/api/v1/departments/{dept_id}",
        headers=admin_headers,
        json={"name": "Robotics & Automation", "code": "ra"},
    )
    assert patched.status_code == 200
    assert patched.json()["code"] == "RA"

    # Non-empty dept blocked (409)
    assert client.delete("/api/v1/departments/1", headers=admin_headers).status_code == 409
    # Empty dept deleted (200)
    assert client.delete(f"/api/v1/departments/{dept_id}", headers=admin_headers).status_code == 200


def test_admin_activities_oversight_filtering_and_rbac(
    client, seeded_db, admin_headers, faculty_headers, student_headers
):
    assert client.get("/api/v1/activities", headers=student_headers).status_code == 403
    assert client.get("/api/v1/activities", headers=faculty_headers).status_code == 403

    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    seeded_db.add_all(
        [
            Activity(
                student_id=student.id,
                title="Cloud Summit",
                category=ActivityCategory.technical,
                level=ActivityLevel.national,
                activity_date=date(2026, 2, 1),
                organizer="AWS",
                status=ActivityStatus.APPROVED,
                points_awarded=16,
            ),
            Activity(
                student_id=student.id,
                title="Art Fest",
                category=ActivityCategory.cultural,
                level=ActivityLevel.college,
                activity_date=date(2026, 2, 2),
                organizer="Culture Club",
                status=ActivityStatus.PENDING,
            ),
        ]
    )
    seeded_db.commit()

    resp = client.get(
        "/api/v1/activities?status=APPROVED&category=technical&department_id=1&search=Cloud",
        headers=admin_headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 1
    assert body["items"][0]["student_name"] == "Student One"
    assert body["items"][0]["department_name"] == "Computer Science"


def test_faculty_verification_queue_history_students_and_bulk_decision(
    client, seeded_db, faculty_headers, student_headers
):
    student1 = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    other_dept_student = _create_user_row(
        seeded_db,
        full_name="Other Dept Student",
        email="otherdept@demo.com",
        role=UserRole.student,
        department_id=2,
        enrollment_no="ENR099",
    )

    a1 = Activity(
        student_id=student1.id,
        title="Pending One",
        category=ActivityCategory.hackathon,
        level=ActivityLevel.national,
        activity_date=date(2026, 2, 1),
        organizer="IEEE",
        status=ActivityStatus.PENDING,
    )
    a2 = Activity(
        student_id=student1.id,
        title="Flagged Two",
        category=ActivityCategory.technical,
        level=ActivityLevel.college,
        activity_date=date(2026, 2, 2),
        organizer="CSI",
        status=ActivityStatus.FLAGGED,
    )
    a3 = Activity(
        student_id=student1.id,
        title="Pending Three",
        category=ActivityCategory.workshop,
        level=ActivityLevel.college,
        activity_date=date(2026, 2, 3),
        organizer="Dept",
        status=ActivityStatus.PENDING,
    )
    a_other = Activity(
        student_id=other_dept_student.id,
        title="Other Dept Activity",
        category=ActivityCategory.technical,
        level=ActivityLevel.college,
        activity_date=date(2026, 2, 4),
        organizer="IT Club",
        status=ActivityStatus.PENDING,
    )
    seeded_db.add_all([a1, a2, a3, a_other])
    seeded_db.commit()

    # Queue populates student_name & department_name
    q_resp = client.get("/api/v1/verification/queue", headers=faculty_headers)
    assert q_resp.status_code == 200
    assert q_resp.json()["total"] == 3
    assert all(item["student_name"] == "Student One" for item in q_resp.json()["items"])
    assert all(item["department_name"] == "Computer Science" for item in q_resp.json()["items"])

    # Whitespace-only rejection remarks rejected
    blank_rej = client.post(
        f"/api/v1/verification/{a1.id}/decision",
        headers=faculty_headers,
        json={"decision": "REJECTED", "remarks": "   "},
    )
    assert blank_rej.status_code == 400

    # Other department isolation
    assert (
        client.post(
            f"/api/v1/verification/{a_other.id}/decision",
            headers=faculty_headers,
            json={"decision": "APPROVED"},
        ).status_code
        == 403
    )

    # Single reject
    rej_resp = client.post(
        f"/api/v1/verification/{a3.id}/decision",
        headers=faculty_headers,
        json={"decision": "REJECTED", "remarks": "Unclear certificate"},
    )
    assert rej_resp.status_code == 200
    assert rej_resp.json()["verifications"][0]["verifier_name"] == "Faculty One"

    # Bulk reject requires remarks
    assert (
        client.post(
            "/api/v1/verification/bulk-decision",
            headers=faculty_headers,
            json={"activity_ids": [a1.id], "decision": "REJECTED", "remarks": "  "},
        ).status_code
        == 400
    )

    # Bulk approve mixed valid, other-dept, and nonexistent IDs
    bulk_resp = client.post(
        "/api/v1/verification/bulk-decision",
        headers=faculty_headers,
        json={"activity_ids": [a1.id, a2.id, a_other.id, 99999], "decision": "APPROVED", "remarks": "Batch OK"},
    )
    assert bulk_resp.status_code == 200
    b_data = bulk_resp.json()
    assert set(b_data["succeeded"]) == {a1.id, a2.id}
    assert len(b_data["failed"]) == 2

    # History shows all 3 reviewed items with verifier_name
    hist = client.get("/api/v1/verification/history", headers=faculty_headers)
    assert hist.status_code == 200
    assert hist.json()["total"] == 3
    assert hist.json()["items"][0]["verifications"][0]["verifier_name"] == "Faculty One"

    # Students roster accessible to faculty (not 403!) and blocked for student
    assert client.get("/api/v1/verification/students", headers=student_headers).status_code == 403
    roster = client.get("/api/v1/verification/students?department_id=1", headers=faculty_headers)
    assert roster.status_code == 200
    assert roster.json()["total"] == 1
    stu_item = roster.json()["items"][0]
    assert stu_item["total_activities"] == 3
    assert stu_item["approved_activities"] == 2
    assert stu_item["total_points"] == 28

    # Student activities endpoint includes all statuses
    stu_acts = client.get(f"/api/v1/verification/students/{student1.id}/activities", headers=faculty_headers)
    assert stu_acts.status_code == 200
    assert stu_acts.json()["total"] == 3
    assert client.get("/api/v1/verification/students/99999/activities", headers=faculty_headers).status_code == 404


def test_faculty_events_department_edit_toggle_and_attendees_csv(
    client, seeded_db, admin_headers, faculty_headers, student_headers
):
    assert (
        client.post(
            "/api/v1/events",
            headers=faculty_headers,
            json={
                "title": "Bad Dept Event",
                "department_id": 9999,
                "event_date": "2026-04-10",
                "level": "college",
                "category": "workshop",
            },
        ).status_code
        == 400
    )

    ev_resp = client.post(
        "/api/v1/events",
        headers=faculty_headers,
        json={
            "title": "AI Bootcamp",
            "description": "Hands-on session",
            "department_id": 5,
            "event_date": "2026-04-10",
            "level": "college",
            "category": "workshop",
            "qr_expires_hours": 24,
        },
    )
    assert ev_resp.status_code == 200
    ev = ev_resp.json()
    assert ev["department_name"] == "CS (AI & Data Science)"
    assert ev["organizer_name"] == "Faculty One"

    # Student check-in succeeds while active
    checkin = client.post(
        "/api/v1/events/checkin",
        headers=student_headers,
        json={"qr_token": ev["qr_token"]},
    )
    assert checkin.status_code == 200

    # Attendees JSON & CSV
    att_json = client.get(f"/api/v1/events/{ev['id']}/attendees", headers=faculty_headers)
    assert att_json.status_code == 200
    assert att_json.json()["total"] == 1
    assert att_json.json()["items"][0]["student_name"] == "Student One"

    att_csv = client.get(f"/api/v1/events/{ev['id']}/attendees?format=csv", headers=faculty_headers)
    assert att_csv.status_code == 200
    assert "text/csv" in att_csv.headers["content-type"]
    assert "Student One" in att_csv.text

    # Deactivate event via PATCH -> blocks further check-ins
    patch_ev = client.patch(
        f"/api/v1/events/{ev['id']}",
        headers=faculty_headers,
        json={"title": "AI Bootcamp (Closed)", "is_active": False},
    )
    assert patch_ev.status_code == 200
    assert patch_ev.json()["is_active"] is False

    _create_user_row(
        seeded_db,
        full_name="Student Late",
        email="late@demo.com",
        password="Password@123",
        role=UserRole.student,
        department_id=5,
        enrollment_no="ENR888",
    )
    late_headers = get_auth_headers(client, "late@demo.com", "Password@123")
    assert (
        client.post(
            "/api/v1/events/checkin",
            headers=late_headers,
            json={"qr_token": ev["qr_token"]},
        ).status_code
        == 400
    )


def test_student_summary_edit_withdraw_resubmit_notifications_portfolio_and_public_verify(
    client, seeded_db, admin_headers, faculty_headers, student_headers, monkeypatch
):
    student1 = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    peer_same_dept = _create_user_row(
        seeded_db,
        full_name="Peer Student",
        email="peer@demo.com",
        password="Password@123",
        role=UserRole.student,
        department_id=1,
        enrollment_no="ENR002",
    )

    # Invalid category -> 422 (no 500)
    bad_enum = client.post(
        "/api/v1/activities",
        headers=student_headers,
        data={
            "title": "Bad Enum",
            "category": "not_a_category",
            "level": "college",
            "activity_date": "2026-03-10",
            "organizer": "IEEE",
        },
        files={"file": ("bad.pdf", _make_pdf_bytes("Test"), "application/pdf")},
    )
    assert bad_enum.status_code == 422

    # Submit valid activity
    sub = client.post(
        "/api/v1/activities",
        headers=student_headers,
        data={
            "title": "Robotics Contest",
            "category": "hackathon",
            "level": "national",
            "activity_date": "2026-03-10",
            "organizer": "IEEE",
        },
        files={"file": ("orig.pdf", _make_pdf_bytes("Awarded to Student One", "Robotics Contest IEEE", "10 Mar 2026"), "application/pdf")},
    )
    assert sub.status_code == 201
    act_id = sub.json()["id"]
    orig_file = sub.json()["proof_file_path"]

    # Edit PENDING activity
    edit_resp = client.patch(
        f"/api/v1/activities/{act_id}",
        headers=student_headers,
        json={"title": "Robotics Contest Finals", "position_or_result": "winner"},
    )
    assert edit_resp.status_code == 200
    assert edit_resp.json()["title"] == "Robotics Contest Finals"

    # Reject then Resubmit with new file (spy BackgroundTasks non-blocking)
    rej = client.post(
        f"/api/v1/verification/{act_id}/decision",
        headers=faculty_headers,
        json={"decision": "REJECTED", "remarks": "Need signed proof"},
    )
    assert rej.status_code == 200

    queued = []
    monkeypatch.setattr(BackgroundTasks, "add_task", lambda self, fn, *a, **kw: queued.append((fn, a)))
    resub = client.post(
        f"/api/v1/activities/{act_id}/resubmit",
        headers=student_headers,
        data={"note": "Uploaded signed PDF"},
        files={"file": ("signed.pdf", _make_pdf_bytes("Signed Certificate", "Student One", "10 Mar 2026"), "application/pdf")},
    )
    assert resub.status_code == 200, resub.text
    resub_data = resub.json()
    assert resub_data["status"] == "PENDING"
    assert resub_data["ocr_status"] == "pending"
    assert resub_data["proof_file_path"] != orig_file
    assert not os.path.exists(os.path.join(settings.UPLOAD_DIR, orig_file))
    assert len(queued) == 1 and queued[0][0] is process_activity_proof

    # Approve activity + give peer fewer points to check department_rank
    client.post(
        f"/api/v1/verification/{act_id}/decision",
        headers=faculty_headers,
        json={"decision": "APPROVED", "remarks": "Good"},
    )
    seeded_db.add(
        Activity(
            student_id=peer_same_dept.id,
            title="Peer Workshop",
            category=ActivityCategory.workshop,
            level=ActivityLevel.college,
            activity_date=date(2026, 3, 5),
            organizer="CSI",
            status=ActivityStatus.APPROVED,
            points_awarded=3,
        )
    )
    # Also add a withdrawable PENDING activity
    withdraw_sub = client.post(
        "/api/v1/activities",
        headers=student_headers,
        data={
            "title": "Draft Activity",
            "category": "other",
            "level": "college",
            "activity_date": "2026-03-11",
            "organizer": "Club",
        },
        files={"file": ("draft.pdf", _make_pdf_bytes("Draft"), "application/pdf")},
    )
    draft_id = withdraw_sub.json()["id"]
    draft_file = withdraw_sub.json()["proof_file_path"]

    # Summary endpoint (not shadowed by /{activity_id}!)
    summary = client.get("/api/v1/activities/summary", headers=student_headers)
    assert summary.status_code == 200
    s_data = summary.json()
    assert s_data["total_points"] == 25  # 10 * 2.0 + 5 winner bonus
    assert s_data["department_rank"] == 1
    assert s_data["counts_by_status"]["APPROVED"] == 1
    assert s_data["counts_by_status"]["PENDING"] == 1

    # Cannot delete APPROVED; can delete PENDING
    assert client.delete(f"/api/v1/activities/{act_id}", headers=student_headers).status_code == 400
    assert client.delete(f"/api/v1/activities/{draft_id}", headers=student_headers).status_code == 200
    assert not os.path.exists(os.path.join(settings.UPLOAD_DIR, draft_file))

    # Notifications for all 3 roles
    for hdrs in (student_headers, faculty_headers, admin_headers):
        n_resp = client.get("/api/v1/notifications", headers=hdrs)
        assert n_resp.status_code == 200
        n_body = n_resp.json()
        assert "items" in n_body and "total" in n_body and "unread_count" in n_body

    # PortfolioResponse & rich PublicVerifyResponse
    port = client.post("/api/v1/portfolio/generate", headers=student_headers)
    assert port.status_code == 200
    p_data = port.json()
    assert p_data["pdf_file_path"] == p_data["file_path"]
    assert p_data["pdf_url"] == f"/api/v1/uploads/{p_data['file_path']}"
    assert p_data["student_name"] == "Student One"
    assert p_data["department_name"] == "Computer Science"

    pub = client.get(f"/api/v1/public/verify/{p_data['verification_token']}")
    assert pub.status_code == 200
    pub_data = pub.json()
    assert pub_data["valid"] is True
    assert pub_data["department"] == "Computer Science"
    assert pub_data["department_name"] == "Computer Science"
    assert pub_data["approved_count"] == 1
    assert pub_data["total_points"] == 25
    assert pub_data["pdf_url"] == p_data["pdf_url"]
    assert len(pub_data["verified_activities"]) == 1
    assert pub_data["category_breakdown"]["hackathon"]["points"] == 25


def test_m1_m2_security_and_ocr_hardening_regressions(
    client, seeded_db, admin_headers, student_headers, monkeypatch
):
    # 1. NUL-byte and whitespace passwords rejected cleanly (422, no 500)
    assert (
        client.post(
            "/api/v1/users",
            headers=admin_headers,
            json={
                "full_name": "Blank Pw",
                "email": "blankpw@college.edu",
                "password": "        ",
                "role": "student",
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/users",
            headers=admin_headers,
            json={
                "full_name": "Nul Pw",
                "email": "nulpw@college.edu",
                "password": "Pass\x00word123",
                "role": "student",
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/auth/change-password",
            headers=student_headers,
            json={"current_password": "Student@123", "new_password": "New\x00Pass123"},
        ).status_code
        == 422
    )

    # 2. verify_password & /auth/login handle NUL bytes without 500
    hashed = hash_password("Student@123")
    assert verify_password("Pass\x00word", hashed) is False
    assert verify_password("", hashed) is False
    with pytest.raises(ValueError):
        hash_password("Bad\x00Pass")

    nul_login = client.post(
        "/api/v1/auth/login",
        data={"username": "student1@demo.com", "password": "Bad\x00Password"},
    )
    assert nul_login.status_code == 401

    # 3. DATE_PATTERNS boundary fix: "2026-03-20" must NOT emit "26-03-20"
    extracted = extract_dates_from_text("Certificate Date: 2026-03-20")
    assert extracted == ["2026-03-20"]

    # 4. process_certificate error clears stale extracted_* & match_score_* fields
    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    act = Activity(
        student_id=student.id,
        title="Stale Reset Test",
        category=ActivityCategory.technical,
        level=ActivityLevel.college,
        activity_date=date(2026, 3, 20),
        organizer="IEEE",
        proof_file_path=None,
        status=ActivityStatus.PENDING,
    )
    seeded_db.add(act)
    seeded_db.flush()
    seeded_db.add(
        OCRResult(
            activity_id=act.id,
            status=OCRStatus.done,
            extracted_text="Old text",
            extracted_name="Old Name",
            extracted_event="Old Event",
            extracted_date="2025-01-01",
            match_score_name=80.0,
            match_score_event=85.0,
            match_score_date=90.0,
            overall_confidence=84.0,
        )
    )
    seeded_db.commit()

    ocr = process_certificate(seeded_db, act.id)
    assert ocr.status == OCRStatus.failed
    assert ocr.extracted_text == ""
    assert ocr.extracted_name is None
    assert ocr.extracted_event is None
    assert ocr.extracted_date is None
    assert ocr.match_score_name is None
    assert ocr.match_score_event is None
    assert ocr.match_score_date is None
    assert ocr.overall_confidence is None


def test_iteration2_csv_password_whitespace_schemas_and_pdf_xml_escaping(
    client, seeded_db, admin_headers, faculty_headers, student_headers
):
    # 1. CSV import password handling:
    #    - whitespace-only ("        " and "   ") -> skipped with "Password must not be blank or whitespace-only"
    #    - space-padded ("  ValidPass@123  ") -> preserved verbatim on login (unstripped 200, stripped 401)
    #    - truly empty cell -> auto-generates valid password
    csv_payload = (
        'email,full_name,role,department_code,enrollment_no,year,password\n'
        'ws8@college.edu,"WS Eight",student,CSE,ENR801,1,"        "\n'
        'ws3@college.edu,"WS Three",student,CSE,ENR802,1,"   "\n'
        'leadsp@college.edu,"Lead Space",student,CSE,ENR803,1,"  ValidPass@123  "\n'
        'blankpw@college.edu,"Blank Cell",student,CSE,ENR804,1,\n'
    ).encode("utf-8")

    imp = client.post(
        "/api/v1/users/import",
        headers=admin_headers,
        files={"file": ("edge_pw.csv", csv_payload, "text/csv")},
    )
    assert imp.status_code == 200, imp.text
    imp_data = imp.json()
    assert imp_data["created"] == 2
    assert imp_data["skipped"] == 2
    assert imp_data["total_rows"] == 4
    assert len(imp_data["errors"]) == 2
    assert all(e["error"] == "Password must not be blank or whitespace-only" for e in imp_data["errors"])
    assert seeded_db.query(User).filter(User.email == "ws8@college.edu").first() is None
    assert seeded_db.query(User).filter(User.email == "ws3@college.edu").first() is None

    # Space-padded password preserved verbatim
    assert (
        client.post(
            "/api/v1/auth/login",
            data={"username": "leadsp@college.edu", "password": "  ValidPass@123  "},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            data={"username": "leadsp@college.edu", "password": "ValidPass@123"},
        ).status_code
        == 401
    )

    # Empty password cell created user with non-empty auto-generated password hash
    blank_user = seeded_db.query(User).filter(User.email == "blankpw@college.edu").first()
    assert blank_user is not None
    assert verify_password("", blank_user.password_hash) is False

    # 2. Whitespace-only strings rejected with 422 across schemas
    assert (
        client.post(
            "/api/v1/users",
            headers=admin_headers,
            json={
                "full_name": "   ",
                "email": "wsname@college.edu",
                "password": "Password@123",
                "role": "student",
            },
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/v1/users/{blank_user.id}",
            headers=admin_headers,
            json={"full_name": " a "},
        ).status_code
        == 422
    )

    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    act = Activity(
        student_id=student.id,
        title="Valid Title",
        category=ActivityCategory.technical,
        level=ActivityLevel.college,
        activity_date=date(2026, 3, 15),
        organizer="Valid Org",
        status=ActivityStatus.PENDING,
    )
    seeded_db.add(act)
    seeded_db.commit()

    assert (
        client.patch(
            f"/api/v1/activities/{act.id}",
            headers=student_headers,
            json={"title": "   "},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/v1/activities/{act.id}",
            headers=student_headers,
            json={"organizer": "\t \n"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/departments",
            headers=admin_headers,
            json={"name": "   ", "code": "XX"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/departments",
            headers=admin_headers,
            json={"name": "Valid Dept", "code": "   "},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/events",
            headers=faculty_headers,
            json={
                "title": "   ",
                "event_date": "2026-04-10",
                "level": "college",
                "category": "workshop",
            },
        ).status_code
        == 422
    )

    # 3. ReportLab PDF XML escaping for unspaced '&' and '<'
    special_dept = client.post(
        "/api/v1/departments",
        headers=admin_headers,
        json={"name": "Bio&Nano<Tech>", "code": "BNT"},
    )
    assert special_dept.status_code == 200
    special_dept_id = special_dept.json()["id"]

    pdf_gen = client.post(
        "/api/v1/reports/generate",
        headers=admin_headers,
        json={
            "academic_year": "2025-2026",
            "department_id": special_dept_id,
            "format": "pdf",
            "report_type": "NAAC&NIRF<2026>",
        },
    )
    assert pdf_gen.status_code == 200, pdf_gen.text
    dl_pdf = client.get(pdf_gen.json()["download_url"], headers=admin_headers)
    assert dl_pdf.status_code == 200
    assert dl_pdf.content.startswith(b"%PDF-")


def test_portfolio_allow_missing_summary_total_approved_and_ocr_race_guards(
    client, seeded_db, student_headers, faculty_headers, monkeypatch
):
    # 1. Portfolio allow_missing behavior: 404 by default, 200 null when allow_missing=true, 200 after generate
    mine_default = client.get("/api/v1/portfolio/mine", headers=student_headers)
    assert mine_default.status_code == 404

    mine_allowed = client.get("/api/v1/portfolio/mine?allow_missing=true", headers=student_headers)
    assert mine_allowed.status_code == 200
    assert mine_allowed.json() is None

    # 2. Capture background OCR task instead of auto-running, approve via bulk-decision,
    #    then run stale OCR task -> must NOT overwrite APPROVED back to FLAGGED
    queued = []
    monkeypatch.setattr(
        BackgroundTasks,
        "add_task",
        lambda self, fn, *args, **kwargs: queued.append((fn, args, kwargs)),
    )

    sub_resp = client.post(
        "/api/v1/activities",
        headers=student_headers,
        data={
            "title": "Race Guard Symposium",
            "category": "hackathon",
            "level": "national",
            "activity_date": "2025-11-06",
            "organizer": "IEEE",
        },
        files={"file": ("minimal1.pdf", _make_pdf_bytes("Bulk1 minimal"), "application/pdf")},
    )
    assert sub_resp.status_code == 201, sub_resp.text
    act_id = sub_resp.json()["id"]
    assert len(queued) == 1
    task_fn_1, task_args_1, task_kwargs_1 = queued.pop()
    assert task_fn_1 is process_activity_proof
    assert task_args_1 == (act_id,)

    bulk_resp = client.post(
        "/api/v1/verification/bulk-decision",
        headers=faculty_headers,
        json={"activity_ids": [act_id], "decision": "APPROVED", "remarks": "Verified"},
    )
    assert bulk_resp.status_code == 200, bulk_resp.text
    assert act_id in bulk_resp.json()["succeeded"]

    # Execute stale/late background task (both with captured expected_gen and without)
    task_fn_1(*task_args_1, **task_kwargs_1)
    process_activity_proof(act_id)

    after_bulk = client.get(f"/api/v1/activities/{act_id}", headers=student_headers)
    assert after_bulk.status_code == 200
    after_bulk_data = after_bulk.json()
    assert after_bulk_data["status"] == "APPROVED"
    assert all(f["rule_code"] != "LOW_OCR_CONFIDENCE" for f in after_bulk_data["anomaly_flags"])

    # 3. Reject -> Resubmit -> run stale pre-resubmit OCR task -> status must remain PENDING
    sub2_resp = client.post(
        "/api/v1/activities",
        headers=student_headers,
        data={
            "title": "Resubmit Race Check",
            "category": "workshop",
            "level": "college",
            "activity_date": "2025-11-02",
            "organizer": "Org A",
        },
        files={"file": ("minimal2.pdf", _make_pdf_bytes("Appeal minimal"), "application/pdf")},
    )
    assert sub2_resp.status_code == 201, sub2_resp.text
    act2_id = sub2_resp.json()["id"]
    assert len(queued) == 1
    stale_fn, stale_args, stale_kwargs = queued.pop()

    rej_resp = client.post(
        f"/api/v1/verification/{act2_id}/decision",
        headers=faculty_headers,
        json={"decision": "REJECTED", "remarks": "Missing details"},
    )
    assert rej_resp.status_code == 200

    resub_resp = client.post(
        f"/api/v1/activities/{act2_id}/resubmit",
        headers=student_headers,
        json={"organizer": "Verified IEEE Organizer", "description": "Updated"},
    )
    assert resub_resp.status_code == 200, resub_resp.text
    assert resub_resp.json()["status"] == "PENDING"
    assert len(queued) == 1

    # Running the stale pre-resubmit task must be a no-op
    stale_fn(*stale_args, **stale_kwargs)
    after_stale = client.get(f"/api/v1/activities/{act2_id}", headers=student_headers)
    assert after_stale.status_code == 200
    assert after_stale.json()["status"] == "PENDING"
    assert after_stale.json()["ocr_status"] == "pending"
    assert all(f["rule_code"] != "LOW_OCR_CONFIDENCE" for f in after_stale.json()["anomaly_flags"])

    # 4. Summary endpoint exposes total_approved_points == total_points
    summary_resp = client.get("/api/v1/activities/summary", headers=student_headers)
    assert summary_resp.status_code == 200
    summary_data = summary_resp.json()
    assert summary_data["total_approved_points"] == summary_data["total_points"]
    assert summary_data["total_approved_points"] == 20  # hackathon national base=10 * 2.0

    # 5. Portfolio endpoints both return 200 with payload after generation
    gen_resp = client.post("/api/v1/portfolio/generate", headers=student_headers)
    assert gen_resp.status_code == 200, gen_resp.text

    mine_after_default = client.get("/api/v1/portfolio/mine", headers=student_headers)
    assert mine_after_default.status_code == 200
    assert mine_after_default.json()["verification_token"] == gen_resp.json()["verification_token"]

    mine_after_allowed = client.get("/api/v1/portfolio/mine?allow_missing=true", headers=student_headers)
    assert mine_after_allowed.status_code == 200
    assert mine_after_allowed.json()["verification_token"] == gen_resp.json()["verification_token"]
