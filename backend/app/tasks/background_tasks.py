"""Celery and local BackgroundTasks for asynchronous processing."""
import logging
import threading
from typing import Optional
from app.core.celery_app import celery_app
from app.db.session import SessionLocal
from app.services.ocr_service import process_certificate
from app.services.anomaly_service import run_anomaly_checks, has_medium_or_high_flags
from app.models.activity import Activity, ActivityStatus
from app.models.ocr_result import OCRResult, OCRStatus

logger = logging.getLogger(__name__)

_locks_guard = threading.Lock()
_activity_locks: dict[int, threading.RLock] = {}
_ocr_generations: dict[int, int] = {}


def get_activity_ocr_lock(activity_id: int) -> threading.RLock:
    """Return a per-activity reentrant lock synchronizing OCR & status transitions."""
    with _locks_guard:
        lock = _activity_locks.get(activity_id)
        if lock is None:
            lock = threading.RLock()
            _activity_locks[activity_id] = lock
        return lock


def bump_ocr_generation(activity_id: int) -> int:
    """Increment and return the OCR generation token, invalidating prior tasks."""
    with _locks_guard:
        new_gen = _ocr_generations.get(activity_id, 0) + 1
        _ocr_generations[activity_id] = new_gen
        return new_gen


def _is_generation_stale(activity_id: int, expected_gen: Optional[int]) -> bool:
    if expected_gen is None:
        return False
    with _locks_guard:
        return _ocr_generations.get(activity_id, 0) != expected_gen


@celery_app.task
def process_activity_proof(activity_id: int, expected_gen: Optional[int] = None):
    """Run OCR and anomaly checks on a newly submitted activity."""
    if _is_generation_stale(activity_id, expected_gen):
        return

    with get_activity_ocr_lock(activity_id):
        if _is_generation_stale(activity_id, expected_gen):
            return

        db = SessionLocal()
        try:
            db.expire_all()
            activity = db.query(Activity).filter(Activity.id == activity_id).first()
            if not activity or activity.status not in (ActivityStatus.PENDING, ActivityStatus.FLAGGED):
                return

            ocr = db.query(OCRResult).filter(OCRResult.activity_id == activity_id).first()
            if ocr is not None and ocr.status != OCRStatus.pending:
                return

            # 1. Run OCR
            process_certificate(db, activity_id)
            if _is_generation_stale(activity_id, expected_gen):
                return

            # 2. Run Anomaly Checks (uncommitted until status update commits atomically)
            run_anomaly_checks(db, activity_id, commit=False)
            if _is_generation_stale(activity_id, expected_gen):
                db.rollback()
                return

            # 3. Determine new status only for activities still awaiting review (atomic SQL guard)
            new_status = (
                ActivityStatus.FLAGGED
                if has_medium_or_high_flags(db, activity_id)
                else ActivityStatus.PENDING
            )
            db.query(Activity).filter(
                Activity.id == activity_id,
                Activity.status.in_([ActivityStatus.PENDING, ActivityStatus.FLAGGED]),
            ).update({Activity.status: new_status}, synchronize_session=False)
            db.commit()
        except Exception:
            db.rollback()
            logger.exception("Failed background processing for activity_id=%s", activity_id)
        finally:
            db.close()


@celery_app.task
def generate_portfolio_task(student_id: int):
    """Generate portfolio PDF asynchronously."""
    db = SessionLocal()
    try:
        from app.services.portfolio_service import generate_portfolio_pdf
        generate_portfolio_pdf(db, student_id)
    finally:
        db.close()


@celery_app.task
def generate_accreditation_report_task(academic_year: str, department_id: int, format: str):
    """Generate report asynchronously."""
    db = SessionLocal()
    try:
        from app.services.report_service import generate_accreditation_report
        # We don't have a place to store report generation status yet, 
        # so for this project we'll just generate it and maybe store the result somewhere if needed.
        # Actually a better design would be a Reports model, but let's keep it simple for now.
        generate_accreditation_report(db, academic_year, department_id, format)
    finally:
        db.close()
