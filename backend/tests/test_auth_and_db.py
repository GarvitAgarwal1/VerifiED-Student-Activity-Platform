import importlib.util
import os
from datetime import date, datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest
from jose import jwt
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.db.session import engine as app_engine
from app.models.activity import Activity, ActivityCategory, ActivityLevel, ActivityStatus
from app.models.anomaly_flag import AnomalyFlag, AnomalySeverity
from app.models.attendance import Attendance
from app.models.audit_log import AuditLog
from app.models.department import Department
from app.models.event import Event
from app.models.ocr_result import OCRResult, OCRStatus
from app.models.portfolio import Portfolio
from app.models.score_rule import ScoreRule
from app.models.user import User, UserRole
from app.models.verification import Verification, VerificationDecision
from scripts.seed import CANONICAL_DEPARTMENTS, seed


def test_register_endpoint_disabled_and_user_not_created(client, seeded_db):
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Rogue Student",
            "email": "rogue@demo.com",
            "password": "Password@123",
            "enrollment_no": "ENR999",
            "year": 1,
            "department_id": 1,
        },
    )
    assert resp.status_code in (404, 405, 410)
    assert seeded_db.query(User).filter(User.email == "rogue@demo.com").first() is None


@pytest.mark.parametrize(
    "email,password",
    [
        ("admin@demo.com", "Admin@123"),
        ("faculty1@demo.com", "Faculty@123"),
        ("student1@demo.com", "Student@123"),
    ],
)
def test_demo_accounts_login_and_token_claims(client, seeded_db, email, password):
    resp = client.post(
        "/api/v1/auth/login",
        data={"username": email, "password": password},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["token_type"] == "bearer"
    access_payload = decode_token(body["access_token"])
    refresh_payload = decode_token(body["refresh_token"])
    assert access_payload["token_type"] == "access"
    assert refresh_payload["token_type"] == "refresh"
    assert access_payload["sub"] == refresh_payload["sub"]


def test_login_invalid_password_and_inactive_user(client, seeded_db):
    bad = client.post(
        "/api/v1/auth/login",
        data={"username": "student1@demo.com", "password": "WrongPassword!"},
    )
    assert bad.status_code == 401

    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    student.is_active = False
    seeded_db.commit()

    inactive = client.post(
        "/api/v1/auth/login",
        data={"username": "student1@demo.com", "password": "Student@123"},
    )
    assert inactive.status_code == 400


def test_auth_me_returns_department_fields(
    client, seeded_db, admin_headers, faculty_headers, student_headers
):
    s_resp = client.get("/api/v1/auth/me", headers=student_headers)
    assert s_resp.status_code == 200
    s_data = s_resp.json()
    assert s_data["role"] == "student"
    assert s_data["department_id"] == 1
    assert s_data["department_name"] == "Computer Science"
    assert s_data["enrollment_no"] == "ENR001"
    assert s_data["year"] == 2

    f_resp = client.get("/api/v1/auth/me", headers=faculty_headers)
    assert f_resp.status_code == 200
    f_data = f_resp.json()
    assert f_data["role"] == "faculty"
    assert f_data["department_id"] == 1
    assert f_data["department_name"] == "Computer Science"

    a_resp = client.get("/api/v1/auth/me", headers=admin_headers)
    assert a_resp.status_code == 200
    a_data = a_resp.json()
    assert a_data["role"] == "admin"
    assert a_data["department_id"] is None
    assert a_data["department_name"] is None

    unauth = client.get("/api/v1/auth/me")
    assert unauth.status_code == 401


def test_token_type_enforcement_and_jwt_edge_cases(client, seeded_db):
    login_resp = client.post(
        "/api/v1/auth/login",
        data={"username": "student1@demo.com", "password": "Student@123"},
    )
    tokens = login_resp.json()
    access_tok = tokens["access_token"]
    refresh_tok = tokens["refresh_token"]

    # Refresh token rejected as Bearer on protected endpoints
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {refresh_tok}"}).status_code
        == 401
    )

    # Access token rejected on /auth/refresh
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": access_tok}).status_code == 401

    # Missing token_type claim rejected on both endpoints
    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    no_type_tok = jwt.encode(
        {"sub": str(student.id), "exp": datetime.now(timezone.utc) + timedelta(minutes=10)},
        settings.SECRET_KEY,
        algorithm="HS256",
    )
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {no_type_tok}"}).status_code
        == 401
    )
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": no_type_tok}).status_code == 401

    # Non-numeric sub returns 401 (never 500)
    bad_sub_access = create_access_token({"sub": "abc"})
    bad_sub_refresh = create_refresh_token({"sub": "abc"})
    assert (
        client.get(
            "/api/v1/auth/me", headers={"Authorization": f"Bearer {bad_sub_access}"}
        ).status_code
        == 401
    )
    assert (
        client.post("/api/v1/auth/refresh", json={"refresh_token": bad_sub_refresh}).status_code
        == 401
    )

    # Expired access and refresh tokens rejected
    expired_access = create_access_token(
        {"sub": str(student.id)}, expires_delta=timedelta(minutes=-1)
    )
    expired_refresh = create_refresh_token(
        {"sub": str(student.id)}, expires_delta=timedelta(minutes=-1)
    )
    assert (
        client.get(
            "/api/v1/auth/me", headers={"Authorization": f"Bearer {expired_access}"}
        ).status_code
        == 401
    )
    assert (
        client.post("/api/v1/auth/refresh", json={"refresh_token": expired_refresh}).status_code
        == 401
    )

    # Valid refresh token issues new valid token pair
    refreshed = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_tok})
    assert refreshed.status_code == 200
    refreshed_body = refreshed.json()
    assert decode_token(refreshed_body["access_token"])["token_type"] == "access"
    assert decode_token(refreshed_body["refresh_token"])["token_type"] == "refresh"
    assert (
        client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {refreshed_body['access_token']}"},
        ).status_code
        == 200
    )

    # Inactive user rejected on /auth/me (400) and /auth/refresh (401)
    student.is_active = False
    seeded_db.commit()
    assert (
        client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {refreshed_body['access_token']}"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/v1/auth/refresh", json={"refresh_token": refreshed_body["refresh_token"]}
        ).status_code
        == 401
    )


def test_change_password_validation_and_audit_log(client, seeded_db, student_headers):
    # Unauthenticated
    assert (
        client.post(
            "/api/v1/auth/change-password",
            json={"current_password": "Student@123", "new_password": "NewPassword@123"},
        ).status_code
        == 401
    )

    # Wrong current password -> 400 (not 401)
    wrong = client.post(
        "/api/v1/auth/change-password",
        headers=student_headers,
        json={"current_password": "Wrong@123", "new_password": "NewPassword@123"},
    )
    assert wrong.status_code == 400

    # Short new password -> 422
    short = client.post(
        "/api/v1/auth/change-password",
        headers=student_headers,
        json={"current_password": "Student@123", "new_password": "12345"},
    )
    assert short.status_code == 422

    # Whitespace-only new password -> 422
    blank = client.post(
        "/api/v1/auth/change-password",
        headers=student_headers,
        json={"current_password": "Student@123", "new_password": "        "},
    )
    assert blank.status_code == 422

    # Same password -> 400
    same = client.post(
        "/api/v1/auth/change-password",
        headers=student_headers,
        json={"current_password": "Student@123", "new_password": "Student@123"},
    )
    assert same.status_code == 400

    # Valid password change -> 200 + AuditLog + old fails + new succeeds
    ok = client.post(
        "/api/v1/auth/change-password",
        headers=student_headers,
        json={"current_password": "Student@123", "new_password": "NewStudent@456"},
    )
    assert ok.status_code == 200
    assert "message" in ok.json()

    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    audit = (
        seeded_db.query(AuditLog)
        .filter(AuditLog.actor_id == student.id, AuditLog.action == "PASSWORD_CHANGED")
        .first()
    )
    assert audit is not None
    assert audit.entity_type == "USER"
    assert audit.entity_id == student.id

    assert (
        client.post(
            "/api/v1/auth/login",
            data={"username": "student1@demo.com", "password": "Student@123"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            data={"username": "student1@demo.com", "password": "NewStudent@456"},
        ).status_code
        == 200
    )


def test_utf8_72_byte_password_limit_enforcement(
    client, seeded_db, student_headers, admin_headers
):
    # >72 UTF-8 bytes (50 chars, 100 bytes) must be rejected with 422 on change-password
    over_utf8 = "é" * 50
    assert len(over_utf8) == 50
    assert len(over_utf8.encode("utf-8")) == 100
    resp_over = client.post(
        "/api/v1/auth/change-password",
        headers=student_headers,
        json={"current_password": "Student@123", "new_password": over_utf8},
    )
    assert resp_over.status_code == 422

    # >72 ASCII bytes must also be rejected with 422 on change-password
    resp_ascii_over = client.post(
        "/api/v1/auth/change-password",
        headers=student_headers,
        json={"current_password": "Student@123", "new_password": "a" * 73},
    )
    assert resp_ascii_over.status_code == 422

    # Exact 72 UTF-8 bytes (36 chars) must be accepted (200) and work for login without truncation
    exact_utf8 = "é" * 36
    assert len(exact_utf8.encode("utf-8")) == 72
    resp_exact = client.post(
        "/api/v1/auth/change-password",
        headers=student_headers,
        json={"current_password": "Student@123", "new_password": exact_utf8},
    )
    assert resp_exact.status_code == 200

    assert (
        client.post(
            "/api/v1/auth/login",
            data={"username": "student1@demo.com", "password": exact_utf8},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            data={"username": "student1@demo.com", "password": "é" * 35},
        ).status_code
        == 401
    )

    # Admin UserCreate: >72 UTF-8 bytes and >72 ASCII bytes rejected with 422
    resp_create_over = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "full_name": "UTF8 Over User",
            "email": "utf8over@college.edu",
            "password": over_utf8,
            "role": "student",
            "department_id": 1,
        },
    )
    assert resp_create_over.status_code == 422
    assert seeded_db.query(User).filter(User.email == "utf8over@college.edu").first() is None

    resp_create_ascii_over = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "full_name": "ASCII Over User",
            "email": "asciiover@college.edu",
            "password": "a" * 73,
            "role": "student",
            "department_id": 1,
        },
    )
    assert resp_create_ascii_over.status_code == 422

    # Admin UserCreate: exact 72 UTF-8 bytes accepted and works for login
    resp_create_exact = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={
            "full_name": "UTF8 Exact User",
            "email": "utf8exact@college.edu",
            "password": exact_utf8,
            "role": "student",
            "department_id": 5,
        },
    )
    assert resp_create_exact.status_code == 200
    assert (
        client.post(
            "/api/v1/auth/login",
            data={"username": "utf8exact@college.edu", "password": exact_utf8},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            data={"username": "utf8exact@college.edu", "password": "é" * 35},
        ).status_code
        == 401
    )


def test_seed_10_canonical_departments_and_idempotency(db_session):
    seed(db=db_session)
    depts = db_session.query(Department).order_by(Department.id).all()
    assert [(d.id, d.name, d.code) for d in depts] == [
        (idx + 1, name, code) for idx, (name, code) in enumerate(CANONICAL_DEPARTMENTS)
    ]
    assert db_session.query(User).count() == 3
    assert db_session.query(ScoreRule).count() == 11

    # Add a pre-existing custom user and verify second seed() preserves everything
    custom_hash = hash_password("Custom@123")
    db_session.add(
        User(
            full_name="Custom Student",
            email="custom@college.edu",
            password_hash=custom_hash,
            role=UserRole.student,
            department_id=5,
            enrollment_no="ENR900",
            year=3,
            is_active=True,
        )
    )
    db_session.commit()

    seed(db=db_session)
    assert db_session.query(Department).count() == 10
    assert db_session.query(User).count() == 4
    assert db_session.query(ScoreRule).count() == 11

    custom = db_session.query(User).filter(User.email == "custom@college.edu").first()
    assert custom is not None
    assert verify_password("Custom@123", custom.password_hash)

    demo_student = db_session.query(User).filter(User.email == "student1@demo.com").first()
    assert demo_student.department_id == 1
    assert verify_password("Student@123", demo_student.password_hash)


def test_sqlite_foreign_keys_on_and_integrity_error(seeded_db):
    # Verify app.db.session.engine listener enables PRAGMA foreign_keys=ON
    with app_engine.connect() as conn:
        assert conn.execute(text("PRAGMA foreign_keys")).scalar() == 1

    assert seeded_db.execute(text("PRAGMA foreign_keys")).scalar() == 1

    # Nonexistent department_id raises IntegrityError
    seeded_db.add(
        User(
            full_name="Invalid Dept User",
            email="baddept@college.edu",
            password_hash=hash_password("Pass@123"),
            role=UserRole.student,
            department_id=9999,
            is_active=True,
        )
    )
    with pytest.raises(IntegrityError):
        seeded_db.commit()
    seeded_db.rollback()

    # Nonexistent student_id on Activity raises IntegrityError
    seeded_db.add(
        Activity(
            student_id=9999,
            title="Orphan Activity",
            category=ActivityCategory.hackathon,
            level=ActivityLevel.national,
            activity_date=date(2025, 1, 15),
            organizer="IEEE",
        )
    )
    with pytest.raises(IntegrityError):
        seeded_db.commit()
    seeded_db.rollback()


def test_activity_cascade_delete_and_attendance_set_null(seeded_db):
    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    faculty = seeded_db.query(User).filter(User.email == "faculty1@demo.com").first()

    ev = Event(
        title="Campus Hackathon",
        organizer_id=faculty.id,
        department_id=1,
        event_date=date(2025, 2, 10),
        level=ActivityLevel.college,
        category=ActivityCategory.hackathon,
        qr_token="qr-test-token-001",
    )
    seeded_db.add(ev)
    seeded_db.flush()

    act = Activity(
        student_id=student.id,
        title="Campus Hackathon Participation",
        category=ActivityCategory.hackathon,
        level=ActivityLevel.college,
        activity_date=date(2025, 2, 10),
        organizer="CSE Dept",
        event_id=ev.id,
        status=ActivityStatus.APPROVED,
    )
    seeded_db.add(act)
    seeded_db.flush()

    seeded_db.add(OCRResult(activity_id=act.id, extracted_text="Sample", status=OCRStatus.done))
    seeded_db.add(
        AnomalyFlag(
            activity_id=act.id,
            rule_code="TEST_FLAG",
            severity=AnomalySeverity.low,
            message="Test flag",
        )
    )
    seeded_db.add(
        Verification(
            activity_id=act.id,
            verifier_id=faculty.id,
            decision=VerificationDecision.APPROVED,
            remarks="Looks good",
        )
    )
    att = Attendance(event_id=ev.id, student_id=student.id, activity_id=act.id)
    seeded_db.add(att)
    seeded_db.commit()

    att_id = att.id

    # Delete activity via ORM -> children cascade delete, attendance.activity_id -> SET NULL
    seeded_db.delete(act)
    seeded_db.commit()
    seeded_db.expire_all()

    assert seeded_db.query(OCRResult).count() == 0
    assert seeded_db.query(AnomalyFlag).count() == 0
    assert seeded_db.query(Verification).count() == 0

    remaining_att = seeded_db.query(Attendance).filter(Attendance.id == att_id).first()
    assert remaining_att is not None
    assert remaining_att.activity_id is None

    assert seeded_db.execute(text("PRAGMA integrity_check")).fetchall() == [("ok",)]
    assert seeded_db.execute(text("PRAGMA foreign_key_check")).fetchall() == []


def test_portfolio_student_relationship_and_public_verify(client, seeded_db):
    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    act = Activity(
        student_id=student.id,
        title="National Symposium",
        category=ActivityCategory.technical,
        level=ActivityLevel.national,
        activity_date=date(2025, 3, 1),
        organizer="ACM",
        status=ActivityStatus.APPROVED,
        points_awarded=16,
    )
    seeded_db.add(act)

    portfolio = Portfolio(
        student_id=student.id,
        verification_token="verify-tok-123",
        file_path="portfolio_test.pdf",
        version=1,
    )
    seeded_db.add(portfolio)
    seeded_db.commit()
    seeded_db.refresh(portfolio)
    seeded_db.refresh(student)

    assert portfolio.student.id == student.id
    assert any(p.id == portfolio.id for p in student.portfolios)

    resp = client.get("/api/v1/public/verify/verify-tok-123")
    assert resp.status_code == 200
    data = resp.json()
    assert data["student_name"] == "Student One"
    assert data["department"] == "Computer Science"
    assert data["total_points"] == 16
    assert data["authenticity"] == "VERIFIED"


def test_alembic_env_registers_all_11_tables(monkeypatch):
    import alembic.context as alembic_context

    captured = {}

    def fake_configure(**kwargs):
        captured.update(kwargs)

    fake_tx = MagicMock()
    fake_tx.__enter__ = MagicMock(return_value=None)
    fake_tx.__exit__ = MagicMock(return_value=False)

    fake_cfg = MagicMock()
    fake_cfg.config_file_name = None
    fake_cfg.get_main_option.return_value = settings.DATABASE_URL

    monkeypatch.setattr(alembic_context, "config", fake_cfg, raising=False)
    monkeypatch.setattr(alembic_context, "configure", fake_configure, raising=False)
    monkeypatch.setattr(alembic_context, "begin_transaction", lambda: fake_tx, raising=False)
    monkeypatch.setattr(alembic_context, "run_migrations", lambda: None, raising=False)
    monkeypatch.setattr(alembic_context, "is_offline_mode", lambda: True, raising=False)

    env_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "alembic", "env.py"
    )
    spec = importlib.util.spec_from_file_location("alembic_env_test_mod", env_path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    expected_tables = {
        "departments",
        "users",
        "activities",
        "verifications",
        "ocr_results",
        "anomaly_flags",
        "events",
        "attendance",
        "score_rules",
        "audit_logs",
        "portfolios",
    }
    assert expected_tables.issubset(set(mod.target_metadata.tables.keys()))
    assert captured.get("render_as_batch") is True
