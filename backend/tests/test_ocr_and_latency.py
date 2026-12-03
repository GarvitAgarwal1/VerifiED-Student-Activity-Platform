import io
import math
import os
import shutil
import socket
import time
from datetime import date

import pytest
from fastapi import BackgroundTasks
from PIL import Image, ImageDraw
from reportlab.pdfgen import canvas
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app.tasks.background_tasks as background_tasks_module
from app.core.celery_app import is_celery_broker_available
from app.core.config import settings
from app.db.base import Base, import_models
from app.models.activity import Activity, ActivityCategory, ActivityLevel, ActivityStatus
from app.models.anomaly_flag import AnomalyFlag, AnomalySeverity
from app.models.department import Department
from app.models.ocr_result import OCRResult, OCRStatus
from app.models.user import User, UserRole
from app.services import anomaly_service, ocr_service
from app.services.ocr_service import (
    compute_match_scores,
    extract_proof_text,
    normalize_date,
    process_certificate,
    validate_confidence,
)
from app.tasks.background_tasks import process_activity_proof


def _build_pdf_bytes(*lines: str) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    y = 750
    for line in lines:
        c.drawString(72, y, line)
        y -= 28
    c.save()
    return buf.getvalue()


def _build_png_bytes(*lines: str) -> bytes:
    img = Image.new("RGB", (1000, 320), "white")
    draw = ImageDraw.Draw(img)
    y = 50
    for line in lines:
        draw.text((40, y), line, fill="black", font_size=28)
        y += 60
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _block_redis_dns(monkeypatch):
    orig_getaddrinfo = socket.getaddrinfo

    def guarded_getaddrinfo(host, *args, **kwargs):
        if host == "redis":
            raise AssertionError("Blocking DNS lookup to 'redis' must not occur")
        return orig_getaddrinfo(host, *args, **kwargs)

    monkeypatch.setattr(socket, "getaddrinfo", guarded_getaddrinfo)


def test_activity_submission_repeated_under_1s_without_redis(
    client, seeded_db, student_headers, monkeypatch
):
    _block_redis_dns(monkeypatch)

    latencies = []
    for idx in range(5):
        pdf_bytes = _build_pdf_bytes(
            "Certificate of Achievement",
            "Awarded to Student One",
            f"National AI Hackathon #{idx} organized by IEEE",
            "Date: 15 March 2026",
        )
        t0 = time.perf_counter()
        resp = client.post(
            "/api/v1/activities",
            headers=student_headers,
            data={
                "title": f"National AI Hackathon #{idx}",
                "category": "hackathon",
                "level": "national",
                "activity_date": "2026-03-15",
                "organizer": "IEEE",
                "description": f"Submission {idx}",
            },
            files={"file": (f"cert_{idx}.pdf", pdf_bytes, "application/pdf")},
        )
        elapsed = time.perf_counter() - t0
        latencies.append(elapsed)

        assert resp.status_code == 201, resp.text
        data = resp.json()
        assert data["student_name"] == "Student One"
        assert data["department_name"] == "Computer Science"
        assert data["ocr_result"] is not None
        assert data["ocr_result"]["status"] == "pending"
        assert data["ocr_status"] == "pending"
        assert elapsed < 1.0, f"Submission #{idx} took {elapsed:.3f}s (>= 1.0s)"

        polled = client.get(f"/api/v1/activities/{data['id']}", headers=student_headers)
        assert polled.status_code == 200
        polled_data = polled.json()
        assert polled_data["ocr_result"]["status"] == "done"
        assert polled_data["ocr_status"] == "done"
        assert polled_data["ocr_result"]["overall_confidence"] >= 70.0


def test_activity_submission_dispatches_background_task_nonblocking(
    client, seeded_db, student_headers, monkeypatch
):
    _block_redis_dns(monkeypatch)
    queued = []

    def spy_add_task(self, func, *args, **kwargs):
        queued.append((func, args, kwargs))

    monkeypatch.setattr(BackgroundTasks, "add_task", spy_add_task)

    pdf_bytes = _build_pdf_bytes(
        "Awarded to Student One",
        "National Robotics Symposium IEEE",
        "15 March 2026",
    )
    t0 = time.perf_counter()
    resp = client.post(
        "/api/v1/activities",
        headers=student_headers,
        data={
            "title": "National Robotics Symposium",
            "category": "technical",
            "level": "national",
            "activity_date": "2026-03-15",
            "organizer": "IEEE",
        },
        files={"file": ("robotics.pdf", pdf_bytes, "application/pdf")},
    )
    elapsed = time.perf_counter() - t0

    assert resp.status_code == 201
    assert elapsed < 0.5
    body = resp.json()
    assert body["status"] == "PENDING"
    assert body["ocr_status"] == "pending"
    assert body["ocr_confidence"] is None
    assert body["ocr_result"]["status"] == "pending"
    assert body["ocr_result"]["overall_confidence"] is None
    assert len(queued) == 1
    assert queued[0][0] is process_activity_proof
    assert queued[0][1] == (body["id"],)


def test_celery_broker_check_bounded_and_oversized_upload_rejected(
    client, seeded_db, student_headers, monkeypatch
):
    monkeypatch.setattr(settings, "USE_CELERY", True)
    monkeypatch.setattr(settings, "CELERY_BROKER_CHECK_TIMEOUT", 0.15)
    monkeypatch.setattr(settings, "CELERY_BROKER_URL", "redis://192.0.2.1:6379/0")

    t0 = time.perf_counter()
    available = is_celery_broker_available()
    elapsed = time.perf_counter() - t0
    assert available is False
    assert elapsed < 0.5

    before_files = set(os.listdir(settings.UPLOAD_DIR)) if os.path.isdir(settings.UPLOAD_DIR) else set()
    monkeypatch.setattr(settings, "MAX_FILE_SIZE", 64)
    big_pdf = b"%PDF-1.4\n" + (b"0" * 200)
    resp = client.post(
        "/api/v1/activities",
        headers=student_headers,
        data={
            "title": "Oversized Upload",
            "category": "workshop",
            "level": "college",
            "activity_date": "2026-03-15",
            "organizer": "Dept",
        },
        files={"file": ("too_big.pdf", big_pdf, "application/pdf")},
    )
    assert resp.status_code == 400
    after_files = set(os.listdir(settings.UPLOAD_DIR)) if os.path.isdir(settings.UPLOAD_DIR) else set()
    assert after_files == before_files


def test_portfolio_generate_under_1s_without_redis_and_public_verify_works(
    client, seeded_db, student_headers, monkeypatch
):
    _block_redis_dns(monkeypatch)
    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    seeded_db.add(
        Activity(
            student_id=student.id,
            title="National Coding Challenge",
            category=ActivityCategory.hackathon,
            level=ActivityLevel.national,
            activity_date=date(2026, 2, 20),
            organizer="ACM",
            status=ActivityStatus.APPROVED,
            points_awarded=20,
        )
    )
    seeded_db.commit()

    for expected_version in (1, 2, 3):
        t0 = time.perf_counter()
        resp = client.post("/api/v1/portfolio/generate", headers=student_headers)
        elapsed = time.perf_counter() - t0

        assert resp.status_code == 200, resp.text
        assert elapsed < 1.0, f"Portfolio generation v{expected_version} took {elapsed:.3f}s"
        data = resp.json()
        assert data["student_id"] == student.id
        assert data["version"] == expected_version
        assert data["status"] == "ready"
        assert data["verification_token"]
        assert data["file_path"]
        assert os.path.isfile(os.path.join(settings.UPLOAD_DIR, data["file_path"]))

    mine_resp = client.get("/api/v1/portfolio/mine", headers=student_headers)
    assert mine_resp.status_code == 200
    token = mine_resp.json()["verification_token"]

    verify_resp = client.get(f"/api/v1/public/verify/{token}")
    assert verify_resp.status_code == 200
    verify_data = verify_resp.json()
    assert verify_data["student_name"] == "Student One"
    assert verify_data["department"] == "Computer Science"
    assert verify_data["total_points"] == 20
    assert verify_data["authenticity"] == "VERIFIED"


def test_missing_tesseract_windows_graceful_unavailable_no_crash(
    seeded_db, monkeypatch
):
    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    img_name = "no_engine_cert.png"
    with open(os.path.join(settings.UPLOAD_DIR, img_name), "wb") as f:
        f.write(_build_png_bytes("Awarded to Student One", "15 Mar 2026"))

    activity = Activity(
        student_id=student.id,
        title="Cloud Workshop",
        category=ActivityCategory.workshop,
        level=ActivityLevel.college,
        activity_date=date(2026, 3, 15),
        organizer="CSI",
        proof_file_path=img_name,
        status=ActivityStatus.PENDING,
    )
    seeded_db.add(activity)
    seeded_db.commit()

    monkeypatch.setattr(shutil, "which", lambda _cmd: None)
    monkeypatch.setattr(ocr_service, "find_tesseract_cmd", lambda: None)
    monkeypatch.setattr(ocr_service, "RapidOCR", None)

    ocr = process_certificate(seeded_db, activity.id)
    assert ocr.status == OCRStatus.unavailable
    assert ocr.overall_confidence is None
    assert ocr.extracted_text == ""
    assert ocr.error_message and "unavailable" in ocr.error_message.lower()

    flags = anomaly_service.run_anomaly_checks(seeded_db, activity.id)
    codes = {f.rule_code for f in flags}
    assert "LOW_OCR_CONFIDENCE" not in codes
    assert anomaly_service.has_medium_or_high_flags(seeded_db, activity.id) is False


def test_tesseract_not_found_error_falls_back_gracefully(monkeypatch):
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    img_name = "tesseract_missing_fallback.png"
    with open(os.path.join(settings.UPLOAD_DIR, img_name), "wb") as f:
        f.write(_build_png_bytes("Student One", "15 Mar 2026"))

    monkeypatch.setattr(ocr_service, "find_tesseract_cmd", lambda: r"C:\Missing\tesseract.exe")

    def raise_not_found(*_args, **_kwargs):
        raise ocr_service.TesseractNotFoundError()

    monkeypatch.setattr(ocr_service.pytesseract, "image_to_string", raise_not_found)
    monkeypatch.setattr(ocr_service, "RapidOCR", None)

    outcome = extract_proof_text(img_name)
    assert outcome.status == OCRStatus.unavailable
    assert outcome.text == ""
    assert outcome.error_message and "Tesseract unavailable" in outcome.error_message


def test_corrupt_missing_and_zero_byte_files_set_failed_status(
    client, seeded_db, student_headers, monkeypatch
):
    _block_redis_dns(monkeypatch)
    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()

    # 1. Missing file on disk
    act_missing = Activity(
        student_id=student.id,
        title="Missing File Proof",
        category=ActivityCategory.technical,
        level=ActivityLevel.college,
        activity_date=date(2026, 3, 15),
        organizer="ACM",
        proof_file_path="does_not_exist.png",
        status=ActivityStatus.PENDING,
    )
    seeded_db.add(act_missing)
    seeded_db.commit()

    ocr_missing = process_certificate(seeded_db, act_missing.id)
    assert ocr_missing.status == OCRStatus.failed
    assert ocr_missing.overall_confidence is None
    assert ocr_missing.extracted_text == ""
    assert ocr_missing.error_message and "not found" in ocr_missing.error_message.lower()

    # 2. Corrupt PNG bytes
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    with open(os.path.join(settings.UPLOAD_DIR, "corrupt.png"), "wb") as f:
        f.write(b"not-a-valid-png-header")

    act_corrupt = Activity(
        student_id=student.id,
        title="Corrupt PNG Proof",
        category=ActivityCategory.technical,
        level=ActivityLevel.college,
        activity_date=date(2026, 3, 15),
        organizer="ACM",
        proof_file_path="corrupt.png",
        status=ActivityStatus.PENDING,
    )
    seeded_db.add(act_corrupt)
    seeded_db.commit()

    ocr_corrupt = process_certificate(seeded_db, act_corrupt.id)
    assert ocr_corrupt.status == OCRStatus.failed
    assert ocr_corrupt.overall_confidence is None
    assert ocr_corrupt.extracted_text == ""
    assert ocr_corrupt.error_message

    # 3. 0-byte PDF upload accepted as 201 and settled to failed (no LOW_OCR_CONFIDENCE)
    resp = client.post(
        "/api/v1/activities",
        headers=student_headers,
        data={
            "title": "Zero Byte PDF",
            "category": "technical",
            "level": "college",
            "activity_date": "2026-03-15",
            "organizer": "IEEE",
        },
        files={"file": ("empty.pdf", b"", "application/pdf")},
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["ocr_result"]["status"] == "pending"

    polled = client.get(f"/api/v1/activities/{body['id']}", headers=student_headers)
    assert polled.status_code == 200
    polled_body = polled.json()
    assert polled_body["ocr_result"]["status"] == "failed"
    assert polled_body["ocr_result"]["overall_confidence"] is None
    assert polled_body["ocr_result"]["error_message"]
    assert all(f["rule_code"] != "LOW_OCR_CONFIDENCE" for f in polled_body["anomaly_flags"])


def test_pure_python_pdf_and_rapidocr_image_extraction(seeded_db, monkeypatch):
    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)

    # Pure-Python PDF (pypdf)
    pdf_name = "valid_cert.pdf"
    with open(os.path.join(settings.UPLOAD_DIR, pdf_name), "wb") as f:
        f.write(
            _build_pdf_bytes(
                "Certificate of Excellence",
                "This is to certify that Student One participated in",
                "National AI Hackathon organized by IEEE",
                "Date: 15th March, 2026",
            )
        )

    act_pdf = Activity(
        student_id=student.id,
        title="National AI Hackathon",
        category=ActivityCategory.hackathon,
        level=ActivityLevel.national,
        activity_date=date(2026, 3, 15),
        organizer="IEEE",
        proof_file_path=pdf_name,
        status=ActivityStatus.PENDING,
    )
    seeded_db.add(act_pdf)
    seeded_db.commit()

    ocr_pdf = process_certificate(seeded_db, act_pdf.id)
    assert ocr_pdf.status == OCRStatus.done
    assert ocr_pdf.error_message is None
    assert "Student One" in ocr_pdf.extracted_text
    assert ocr_pdf.match_score_date == 100.0
    assert ocr_pdf.overall_confidence >= 70.0

    # Pure-Python Image OCR (RapidOCR) with Tesseract disabled
    monkeypatch.setattr(ocr_service, "find_tesseract_cmd", lambda: None)
    png_name = "valid_cert.png"
    with open(os.path.join(settings.UPLOAD_DIR, png_name), "wb") as f:
        f.write(
            _build_png_bytes(
                "Certificate awarded to Student One",
                "National AI Hackathon IEEE",
                "15 Mar 2026",
            )
        )

    act_png = Activity(
        student_id=student.id,
        title="National AI Hackathon",
        category=ActivityCategory.hackathon,
        level=ActivityLevel.national,
        activity_date=date(2026, 3, 15),
        organizer="IEEE",
        proof_file_path=png_name,
        status=ActivityStatus.PENDING,
    )
    seeded_db.add(act_png)
    seeded_db.commit()

    ocr_png = process_certificate(seeded_db, act_png.id)
    assert ocr_png.status == OCRStatus.done
    assert ocr_png.error_message is None
    assert ocr_png.extracted_text.strip() != ""
    assert ocr_png.overall_confidence is not None
    assert math.isfinite(ocr_png.overall_confidence)
    assert 0.0 <= ocr_png.overall_confidence <= 100.0


def test_confidence_validation_and_process_certificate_error_handling(
    seeded_db, monkeypatch
):
    assert validate_confidence(0) == 0.0
    assert validate_confidence(0.0) == 0.0
    assert validate_confidence(42.567) == 42.57
    assert validate_confidence(100.0) == 100.0

    for bad_val in (
        float("nan"),
        float("inf"),
        float("-inf"),
        -5.0,
        150.0,
        None,
        True,
        False,
        "invalid",
    ):
        with pytest.raises(ValueError):
            validate_confidence(bad_val)

    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    pdf_name = "bad_conf.pdf"
    with open(os.path.join(settings.UPLOAD_DIR, pdf_name), "wb") as f:
        f.write(_build_pdf_bytes("Student One", "Hackathon", "2026-03-15"))

    act = Activity(
        student_id=student.id,
        title="Hackathon",
        category=ActivityCategory.hackathon,
        level=ActivityLevel.college,
        activity_date=date(2026, 3, 15),
        organizer="Dept",
        proof_file_path=pdf_name,
        status=ActivityStatus.PENDING,
    )
    seeded_db.add(act)
    seeded_db.commit()

    monkeypatch.setattr(
        ocr_service,
        "compute_match_scores",
        lambda **_kw: {
            "match_score_name": 90.0,
            "match_score_event": 90.0,
            "match_score_date": 100.0,
            "overall_confidence": float("nan"),
            "extracted_name": "Student One",
            "extracted_event": "Hackathon",
            "extracted_date": "2026-03-15",
            "mismatch_flags": [],
        },
    )
    ocr = process_certificate(seeded_db, act.id)
    assert ocr.status == OCRStatus.failed
    assert ocr.overall_confidence is None
    assert ocr.extracted_text == ""
    assert ocr.error_message and "non-finite" in ocr.error_message.lower()


def test_date_normalization_matches_diverse_formats_and_rejects_different_day():
    assert normalize_date("2026-03-15") == date(2026, 3, 15)
    assert normalize_date("15 Mar 2026") == date(2026, 3, 15)
    assert normalize_date("March 15, 2026") == date(2026, 3, 15)
    assert normalize_date("15th March, 2026") == date(2026, 3, 15)
    assert normalize_date("15/03/2026") == date(2026, 3, 15)

    for matching_str in (
        "15 Mar 2026",
        "March 15, 2026",
        "15/03/2026",
        "15th March, 2026",
        "15-03-2026",
    ):
        scores = compute_match_scores(
            extracted_text=f"Awarded to Student One for Tech Fest on {matching_str}",
            student_name="Student One",
            activity_title="Tech Fest",
            organizer="College",
            activity_date="2026-03-15",
        )
        assert scores["match_score_date"] == 100.0, f"Failed to match {matching_str}"
        assert "date_mismatch" not in scores["mismatch_flags"]

    mismatch_scores = compute_match_scores(
        extracted_text="Awarded to Student One for Tech Fest on 2026-03-20",
        student_name="Student One",
        activity_title="Tech Fest",
        organizer="College",
        activity_date="2026-03-15",
    )
    assert mismatch_scores["match_score_date"] == 0.0
    assert "date_mismatch" in mismatch_scores["mismatch_flags"]


def test_anomaly_low_confidence_only_when_done_and_duplicate_polling(
    client, seeded_db, student_headers, monkeypatch
):
    _block_redis_dns(monkeypatch)
    student = seeded_db.query(User).filter(User.email == "student1@demo.com").first()

    # 1. LOW_OCR_CONFIDENCE triggers ONLY for OCRStatus.done + confidence < 40
    for status_val, conf, expect_flag in [
        (OCRStatus.done, 25.0, True),
        (OCRStatus.done, 40.0, False),
        (OCRStatus.done, 85.0, False),
        (OCRStatus.unavailable, None, False),
        (OCRStatus.failed, None, False),
        (OCRStatus.pending, None, False),
    ]:
        act = Activity(
            student_id=student.id,
            title=f"Activity {status_val.value} {conf}",
            category=ActivityCategory.technical,
            level=ActivityLevel.college,
            activity_date=date(2026, 1, 10),
            organizer=f"Org {status_val.value} {conf}",
            status=ActivityStatus.PENDING,
        )
        seeded_db.add(act)
        seeded_db.flush()
        seeded_db.add(
            OCRResult(
                activity_id=act.id,
                status=status_val,
                overall_confidence=conf,
                extracted_text="Sample text" if status_val == OCRStatus.done else "",
            )
        )
        seeded_db.commit()

        flags = anomaly_service.run_anomaly_checks(seeded_db, act.id)
        has_low_conf = any(f.rule_code == "LOW_OCR_CONFIDENCE" for f in flags)
        assert has_low_conf is expect_flag, f"Unexpected LOW_OCR_CONFIDENCE for {status_val}, {conf}"

    # 2. Duplicate file flags immediately on POST & GET endpoints reflect updated OCR
    dup_pdf = _build_pdf_bytes(
        "Awarded to Student One",
        "National Science Congress IEEE",
        "15 March 2026",
    )
    first_resp = client.post(
        "/api/v1/activities",
        headers=student_headers,
        data={
            "title": "National Science Congress",
            "category": "technical",
            "level": "national",
            "activity_date": "2026-03-15",
            "organizer": "IEEE",
        },
        files={"file": ("dup.pdf", dup_pdf, "application/pdf")},
    )
    assert first_resp.status_code == 201
    first_id = first_resp.json()["id"]

    second_resp = client.post(
        "/api/v1/activities",
        headers=student_headers,
        data={
            "title": "National Science Congress Copy",
            "category": "technical",
            "level": "national",
            "activity_date": "2026-03-15",
            "organizer": "IEEE",
        },
        files={"file": ("dup2.pdf", dup_pdf, "application/pdf")},
    )
    assert second_resp.status_code == 201
    second_data = second_resp.json()
    assert second_data["status"] == "FLAGGED"
    assert any(f["rule_code"] == "DUPLICATE_FILE" for f in second_data["anomaly_flags"])

    # Polling visibility via GET /{id} and GET /mine
    get_one = client.get(f"/api/v1/activities/{first_id}", headers=student_headers)
    assert get_one.status_code == 200
    assert get_one.json()["ocr_result"]["status"] == "done"
    assert get_one.json()["ocr_status"] == "done"

    get_mine = client.get("/api/v1/activities/mine", headers=student_headers)
    assert get_mine.status_code == 200
    mine_ids = {item["id"]: item for item in get_mine.json()["items"]}
    assert first_id in mine_ids
    assert mine_ids[first_id]["ocr_status"] == "done"


def test_anomaly_checks_atomic_no_empty_flags_window(tmp_path, monkeypatch):
    """Concurrent SQLite readers must never observe FLAGGED status with empty anomaly_flags mid-check."""
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(upload_dir))

    pdf_name = "shared_cert.pdf"
    (upload_dir / pdf_name).write_bytes(
        _build_pdf_bytes(
            "Certificate of Merit",
            "Awarded to Student One",
            "National Hackathon IEEE",
            "15 March 2026",
        )
    )

    db_path = tmp_path / "race.db"
    engine = create_engine(
        f"sqlite:///{db_path}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )
    import_models()
    Base.metadata.create_all(bind=engine)
    LocalSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    try:
        setup_db = LocalSession()
        dept = Department(name="Computer Science", code="CSE")
        setup_db.add(dept)
        setup_db.flush()

        student = User(
            full_name="Student One",
            email="student1@demo.com",
            password_hash="not-used-in-db-test",
            role=UserRole.student,
            department_id=dept.id,
            enrollment_no="CSE001",
            year=3,
            is_active=True,
        )
        setup_db.add(student)
        setup_db.flush()

        shared_hash = "deadbeef" * 8
        act1 = Activity(
            student_id=student.id,
            title="National Hackathon Original",
            category=ActivityCategory.hackathon,
            level=ActivityLevel.national,
            activity_date=date(2026, 3, 15),
            organizer="IEEE",
            proof_file_path=pdf_name,
            proof_file_hash=shared_hash,
            status=ActivityStatus.PENDING,
        )
        act2 = Activity(
            student_id=student.id,
            title="National Hackathon Duplicate",
            category=ActivityCategory.hackathon,
            level=ActivityLevel.national,
            activity_date=date(2026, 3, 15),
            organizer="IEEE",
            proof_file_path=pdf_name,
            proof_file_hash=shared_hash,
            status=ActivityStatus.FLAGGED,
        )
        setup_db.add_all([act1, act2])
        setup_db.flush()

        setup_db.add(
            OCRResult(
                activity_id=act2.id,
                status=OCRStatus.done,
                overall_confidence=95.0,
                extracted_text="Certificate Student One National Hackathon IEEE 15 March 2026",
                mismatch_flags=[],
            )
        )
        setup_db.add(
            AnomalyFlag(
                activity_id=act2.id,
                rule_code="DUPLICATE_FILE",
                severity=AnomalySeverity.high,
                message="Initial duplicate flag",
            )
        )
        setup_db.commit()
        act2_id = act2.id
        setup_db.close()

        orig_create_flag = anomaly_service._create_flag
        mid_check_observations = []

        def spying_create_flag(db, activity_id, rule_code, severity, message, commit=False):
            if activity_id == act2_id and rule_code == "DUPLICATE_FILE":
                reader_db = LocalSession()
                try:
                    reader_act = reader_db.query(Activity).filter(Activity.id == act2_id).first()
                    reader_flags = reader_db.query(AnomalyFlag).filter(AnomalyFlag.activity_id == act2_id).all()
                    mid_check_observations.append(
                        (reader_act.status, [f.rule_code for f in reader_flags])
                    )
                finally:
                    reader_db.close()
            return orig_create_flag(db, activity_id, rule_code, severity, message, commit=commit)

        monkeypatch.setattr(anomaly_service, "_create_flag", spying_create_flag)

        # 1. Direct run_anomaly_checks(..., commit=False) + atomic commit
        writer_db = LocalSession()
        try:
            anomaly_service.run_anomaly_checks(writer_db, act2_id, commit=False)
            new_status = (
                ActivityStatus.FLAGGED
                if anomaly_service.has_medium_or_high_flags(writer_db, act2_id)
                else ActivityStatus.PENDING
            )
            writer_db.query(Activity).filter(Activity.id == act2_id).update(
                {Activity.status: new_status}, synchronize_session=False
            )
            writer_db.commit()
        finally:
            writer_db.close()

        assert len(mid_check_observations) == 1
        obs_status, obs_codes = mid_check_observations[0]
        assert obs_status == ActivityStatus.FLAGGED
        assert "DUPLICATE_FILE" in obs_codes

        # 2. Full process_activity_proof background task execution against file-backed SQLite
        reset_db = LocalSession()
        try:
            ocr_row = reset_db.query(OCRResult).filter(OCRResult.activity_id == act2_id).first()
            ocr_row.status = OCRStatus.pending
            reset_db.commit()
        finally:
            reset_db.close()

        monkeypatch.setattr(background_tasks_module, "SessionLocal", LocalSession)
        process_activity_proof(act2_id)

        assert len(mid_check_observations) == 2
        bg_status, bg_codes = mid_check_observations[1]
        assert bg_status == ActivityStatus.FLAGGED
        assert "DUPLICATE_FILE" in bg_codes

        verify_db = LocalSession()
        try:
            final_act = verify_db.query(Activity).filter(Activity.id == act2_id).first()
            final_flags = verify_db.query(AnomalyFlag).filter(AnomalyFlag.activity_id == act2_id).all()
            dup_flags = [f for f in final_flags if f.rule_code == "DUPLICATE_FILE"]
            assert final_act.status == ActivityStatus.FLAGGED
            assert len(dup_flags) == 1
            assert final_act.ocr_result.status == OCRStatus.done
        finally:
            verify_db.close()
    finally:
        engine.dispose()
