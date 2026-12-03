"""OCR service for extracting and cross-checking certificate data."""
import math
import os
import re
import shutil
import threading
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import List, Optional

from PIL import Image, ImageEnhance
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.activity import Activity
from app.models.ocr_result import OCRResult, OCRStatus

try:
    import pytesseract
    from pytesseract import TesseractNotFoundError
except ImportError:
    pytesseract = None

    class TesseractNotFoundError(Exception):
        pass

_UNSET = object()

convert_from_path = _UNSET
pypdf = _UNSET
pypdfium2 = _UNSET
np = _UNSET
RapidOCR = _UNSET
fuzz = _UNSET

_import_lock = threading.Lock()
_rapidocr_engine = None
_rapidocr_cls = None
_rapidocr_lock = threading.Lock()


def _get_convert_from_path():
    global convert_from_path
    if convert_from_path is _UNSET:
        with _import_lock:
            if convert_from_path is _UNSET:
                try:
                    from pdf2image import convert_from_path as _convert_from_path
                    convert_from_path = _convert_from_path
                except ImportError:
                    convert_from_path = None
    return convert_from_path


def _get_pypdf():
    global pypdf
    if pypdf is _UNSET:
        with _import_lock:
            if pypdf is _UNSET:
                try:
                    import pypdf as _pypdf
                    pypdf = _pypdf
                except ImportError:
                    pypdf = None
    return pypdf


def _get_pypdfium2():
    global pypdfium2
    if pypdfium2 is _UNSET:
        with _import_lock:
            if pypdfium2 is _UNSET:
                try:
                    import pypdfium2 as _pypdfium2
                    pypdfium2 = _pypdfium2
                except ImportError:
                    pypdfium2 = None
    return pypdfium2


def _get_numpy():
    global np
    if np is _UNSET:
        with _import_lock:
            if np is _UNSET:
                try:
                    import numpy as _np
                    np = _np
                except ImportError:
                    np = None
    return np


def _get_rapidocr_cls():
    global RapidOCR
    if RapidOCR is _UNSET:
        with _import_lock:
            if RapidOCR is _UNSET:
                try:
                    from rapidocr_onnxruntime import RapidOCR as _RapidOCR
                    RapidOCR = _RapidOCR
                except ImportError:
                    try:
                        from rapidocr import RapidOCR as _RapidOCR
                        RapidOCR = _RapidOCR
                    except ImportError:
                        RapidOCR = None
    return RapidOCR


def _get_fuzz():
    global fuzz
    if fuzz is _UNSET:
        with _import_lock:
            if fuzz is _UNSET:
                try:
                    from rapidfuzz import fuzz as _fuzz
                    fuzz = _fuzz
                except ImportError:
                    fuzz = None
    return fuzz


@dataclass
class ExtractionOutcome:
    text: str
    status: OCRStatus
    error_message: Optional[str] = None
    engine: Optional[str] = None


DATE_PATTERNS = [
    r'(?<!\d)\d{4}[/-]\d{1,2}[/-]\d{1,2}(?!\d)',
    r'(?<!\d)\d{1,2}[/-]\d{1,2}[/-]\d{2,4}(?!\d)',
    r'\d{1,2}(?:st|nd|rd|th)?[\s\-]+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*,?(?:[\s\-]+)\d{4}',
    r'(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}',
]

_ORDINAL_RE = re.compile(r'(\d{1,2})(?:st|nd|rd|th)\b', re.IGNORECASE)

_DATE_FORMATS = (
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%d %b %Y",
    "%d %B %Y",
    "%b %d, %Y",
    "%B %d, %Y",
    "%b %d %Y",
    "%B %d %Y",
    "%d-%b-%Y",
    "%d-%B-%Y",
    "%d/%m/%Y",
    "%d-%m-%Y",
    "%m/%d/%Y",
    "%m-%d-%Y",
    "%d/%m/%y",
    "%d-%m-%y",
    "%m/%d/%y",
    "%m-%d-%y",
)


def find_tesseract_cmd() -> Optional[str]:
    """Locate Tesseract binary on PATH or standard Windows install paths."""
    if pytesseract is None:
        return None

    which_cmd = shutil.which("tesseract")
    if which_cmd and os.path.isfile(which_cmd):
        pytesseract.pytesseract.tesseract_cmd = which_cmd
        return which_cmd

    configured = getattr(pytesseract.pytesseract, "tesseract_cmd", None)
    if configured and configured != "tesseract" and os.path.isfile(configured):
        return configured

    candidates = [
        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
        r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
    ]
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        candidates.append(os.path.join(local_app_data, "Programs", "Tesseract-OCR", "tesseract.exe"))

    for path in candidates:
        if os.path.isfile(path):
            pytesseract.pytesseract.tesseract_cmd = path
            return path

    return None


def find_poppler_path() -> Optional[str]:
    """Locate Poppler bin directory on PATH or standard Windows paths."""
    pdftoppm = shutil.which("pdftoppm")
    if pdftoppm:
        return os.path.dirname(pdftoppm)

    candidates = [
        r"C:\Program Files\poppler\Library\bin",
        r"C:\Program Files\poppler\bin",
        r"C:\poppler\Library\bin",
        r"C:\poppler\bin",
    ]
    for directory in candidates:
        if os.path.isfile(os.path.join(directory, "pdftoppm.exe")) or os.path.isfile(
            os.path.join(directory, "pdftoppm")
        ):
            return directory

    return None


def _get_rapidocr_engine():
    """Return a cached pure-Python RapidOCR engine instance if available."""
    global _rapidocr_engine, _rapidocr_cls
    rapidocr_cls = _get_rapidocr_cls()
    if rapidocr_cls is None:
        return None
    if _rapidocr_engine is None or _rapidocr_cls is not rapidocr_cls:
        with _rapidocr_lock:
            if _rapidocr_engine is None or _rapidocr_cls is not rapidocr_cls:
                _rapidocr_engine = rapidocr_cls()
                _rapidocr_cls = rapidocr_cls
    return _rapidocr_engine


def _run_rapidocr_on_image(img: Image.Image) -> str:
    """Run RapidOCR on a PIL image and join recognized text lines."""
    engine = _get_rapidocr_engine()
    np_mod = _get_numpy()
    if engine is None or np_mod is None:
        raise RuntimeError("RapidOCR engine is unavailable")
    rgb = img.convert("RGB")
    result = engine(np_mod.array(rgb))
    lines = result[0] if isinstance(result, tuple) else getattr(result, "txts", result)
    if not lines:
        return ""
    extracted_parts: List[str] = []
    for item in lines:
        if isinstance(item, (list, tuple)) and len(item) >= 2 and isinstance(item[1], str):
            extracted_parts.append(item[1])
        elif isinstance(item, str):
            extracted_parts.append(item)
    return "\n".join(part for part in extracted_parts if part)


def validate_confidence(value) -> float:
    """Validate that a confidence score is a finite float in [0.0, 100.0]."""
    if value is None or isinstance(value, bool):
        raise ValueError(f"Invalid confidence score: {value!r}")
    try:
        num = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Invalid non-numeric confidence score: {value!r}") from exc
    if not math.isfinite(num):
        raise ValueError(f"Non-finite confidence score: {value!r}")
    if num < 0.0 or num > 100.0:
        raise ValueError(f"Confidence score out of [0.0, 100.0] range: {num}")
    return round(num, 2)


def parse_date_candidates(raw: str) -> List[date]:
    """Parse a date string into all valid canonical date candidates."""
    if not raw or not isinstance(raw, str):
        return []
    cleaned = _ORDINAL_RE.sub(r"\1", raw.strip())
    cleaned = re.sub(r"\s+", " ", cleaned)
    cleaned_no_comma = cleaned.replace(",", "")
    candidates: List[date] = []
    for candidate_str in (cleaned, cleaned_no_comma):
        for fmt in _DATE_FORMATS:
            try:
                parsed = datetime.strptime(candidate_str, fmt).date()
                if parsed not in candidates:
                    candidates.append(parsed)
            except ValueError:
                continue
    return candidates


def normalize_date(raw: str) -> Optional[date]:
    """Normalize a date string to its primary canonical date, or None if unparseable."""
    candidates = parse_date_candidates(raw)
    return candidates[0] if candidates else None


def preprocess_image(image: Image.Image) -> Image.Image:
    """Preprocess image for better OCR accuracy."""
    img = image.convert("L")
    img = img.resize((img.width * 2, img.height * 2), Image.LANCZOS)
    enhancer = ImageEnhance.Contrast(img)
    img = enhancer.enhance(2.0)
    enhancer = ImageEnhance.Sharpness(img)
    img = enhancer.enhance(2.0)
    return img


def _ocr_pil_image(img: Image.Image) -> ExtractionOutcome:
    """Run Tesseract if present on host, else fall back cleanly to RapidOCR."""
    tesseract_cmd = find_tesseract_cmd()
    last_error: Optional[str] = None

    if tesseract_cmd is not None and pytesseract is not None:
        try:
            processed = preprocess_image(img)
            text = pytesseract.image_to_string(processed) or ""
            return ExtractionOutcome(text=text, status=OCRStatus.done, engine="tesseract")
        except (TesseractNotFoundError, FileNotFoundError, OSError) as exc:
            last_error = f"Tesseract unavailable: {exc}"
        except Exception as exc:
            last_error = f"Tesseract OCR error: {exc}"

    try:
        engine = _get_rapidocr_engine()
    except Exception as exc:
        engine = None
        last_error = f"RapidOCR initialization failed: {exc}"

    if engine is not None and _get_numpy() is not None:
        try:
            text = _run_rapidocr_on_image(img)
            return ExtractionOutcome(text=text, status=OCRStatus.done, engine="rapidocr")
        except Exception as exc:
            return ExtractionOutcome(
                text="",
                status=OCRStatus.failed,
                error_message=f"RapidOCR execution failed: {exc}",
            )

    return ExtractionOutcome(
        text="",
        status=OCRStatus.unavailable,
        error_message=last_error
        or "No OCR engine available (Tesseract not found and RapidOCR unavailable)",
    )


def extract_proof_text(file_path: str) -> ExtractionOutcome:
    """Extract text from a PDF or image file with structured status & error reporting."""
    if not file_path:
        return ExtractionOutcome(
            text="",
            status=OCRStatus.failed,
            error_message="Proof file path is empty",
        )

    full_path = file_path if os.path.isabs(file_path) else os.path.join(settings.UPLOAD_DIR, file_path)
    if not os.path.exists(full_path):
        return ExtractionOutcome(
            text="",
            status=OCRStatus.failed,
            error_message=f"Proof file not found: {file_path}",
        )

    if os.path.getsize(full_path) == 0:
        return ExtractionOutcome(
            text="",
            status=OCRStatus.failed,
            error_message=f"Proof file is empty (0 bytes): {file_path}",
        )

    if file_path.lower().endswith(".pdf"):
        pypdf_error: Optional[str] = None
        pypdf_mod = _get_pypdf()
        if pypdf_mod is not None:
            try:
                reader = pypdf_mod.PdfReader(full_path)
                page_texts = [(page.extract_text() or "") for page in reader.pages[:5]]
                embedded_text = "\n".join(t for t in page_texts if t.strip()).strip()
                if len(embedded_text) >= 3:
                    return ExtractionOutcome(text=embedded_text, status=OCRStatus.done, engine="pypdf")
            except Exception as exc:
                # Fall back to rasterizing via pypdfium2/pdf2image if pypdf fails to parse
                pypdf_error = f"Corrupt or unreadable PDF (pypdf): {exc}"

        rendered_images: List[Image.Image] = []
        pypdfium2_mod = _get_pypdfium2()
        convert_fn = _get_convert_from_path()
        if pypdfium2_mod is not None:
            pdf_doc = None
            try:
                pdf_doc = pypdfium2_mod.PdfDocument(full_path)
                for idx in range(min(3, len(pdf_doc))):
                    page = pdf_doc[idx]
                    rendered_images.append(page.render(scale=2.0).to_pil())
            except Exception as exc:
                return ExtractionOutcome(
                    text="",
                    status=OCRStatus.failed,
                    error_message=f"Failed rendering PDF with pypdfium2: {exc}",
                )
            finally:
                if pdf_doc is not None:
                    try:
                        pdf_doc.close()
                    except Exception:
                        pass
        elif convert_fn is not None and find_poppler_path() is not None:
            try:
                rendered_images = convert_fn(
                    full_path, first_page=1, last_page=3, poppler_path=find_poppler_path()
                )
            except Exception as exc:
                return ExtractionOutcome(
                    text="",
                    status=OCRStatus.failed,
                    error_message=f"Failed rendering PDF with pdf2image: {exc}",
                )
        elif pypdf_error is not None:
            return ExtractionOutcome(
                text="",
                status=OCRStatus.failed,
                error_message=pypdf_error,
            )
        else:
            return ExtractionOutcome(
                text="",
                status=OCRStatus.unavailable,
                error_message="PDF contains no embedded text and no PDF renderer (pypdfium2/Poppler) is available",
            )

        if not rendered_images:
            return ExtractionOutcome(
                text="",
                status=OCRStatus.failed,
                error_message="PDF contained zero renderable pages",
            )

        text_parts: List[str] = []
        used_engine: Optional[str] = None
        for img in rendered_images:
            outcome = _ocr_pil_image(img)
            if outcome.status != OCRStatus.done:
                return outcome
            used_engine = outcome.engine
            if outcome.text:
                text_parts.append(outcome.text)

        return ExtractionOutcome(
            text="\n".join(text_parts),
            status=OCRStatus.done,
            engine=f"pdf+{used_engine}" if used_engine else "pdf",
        )

    try:
        with Image.open(full_path) as img:
            img.load()
            rgb_img = img.convert("RGB")
    except Exception as exc:
        return ExtractionOutcome(
            text="",
            status=OCRStatus.failed,
            error_message=f"Corrupt or unreadable image file: {exc}",
        )

    return _ocr_pil_image(rgb_img)


def extract_text_from_image(file_path: str) -> str:
    """Compatibility wrapper returning extracted text or empty string (never OCR_ERROR)."""
    outcome = extract_proof_text(file_path)
    return outcome.text if outcome.status == OCRStatus.done else ""


def extract_dates_from_text(text: str) -> List[str]:
    """Extract date strings from text using regex patterns."""
    dates: List[str] = []
    for pattern in DATE_PATTERNS:
        found = re.findall(pattern, text, re.IGNORECASE)
        for match in found:
            if match not in dates:
                dates.append(match)
    return dates


def extract_name_candidates(text: str) -> List[str]:
    """Extract potential name candidates from certificate text."""
    name_patterns = [
        r'(?:awarded to|presented to|certif(?:y|ied) that|this is to certify that|participant)\s*[:\-]?\s*([A-Z][a-zA-Z \.]{3,50})',
        r'(?:Mr\.|Ms\.|Mrs\.|Dr\.)\s+([A-Z][a-zA-Z \.]{3,50})',
        r'(?:Name|Student)\s*[:\-]\s*([A-Z][a-zA-Z \.]{3,50})',
    ]
    candidates = []
    for pattern in name_patterns:
        found = re.findall(pattern, text, re.IGNORECASE)
        candidates.extend([n.strip() for n in found if len(n.strip()) > 3])
    return candidates


def extract_event_candidates(text: str) -> List[str]:
    """Extract potential event/competition names from text."""
    event_patterns = [
        r'(?:hackathon|competition|workshop|conference|seminar|symposium|fest|tournament|olympiad|challenge)\s*[:\-]?\s*([A-Za-z0-9 \-\']{3,80})',
        r'([A-Za-z0-9 \-\']{3,80})\s*(?:hackathon|competition|workshop|conference|seminar|symposium|fest|tournament|olympiad|challenge)',
    ]
    candidates = []
    for pattern in event_patterns:
        found = re.findall(pattern, text, re.IGNORECASE)
        candidates.extend([e.strip() for e in found if len(e.strip()) > 3])
    return candidates


def compute_match_scores(
    extracted_text: str,
    student_name: str,
    activity_title: str,
    organizer: str,
    activity_date: str,
) -> dict:
    """Compare extracted text against submitted activity data using fuzzy & normalized matching."""
    fuzz_mod = _get_fuzz()
    if fuzz_mod is None:
        return {
            "match_score_name": 0.0,
            "match_score_event": 0.0,
            "match_score_date": 0.0,
            "overall_confidence": 0.0,
            "extracted_name": None,
            "extracted_event": None,
            "extracted_date": None,
            "mismatch_flags": ["rapidfuzz_not_available"],
        }

    mismatch_flags = []
    text_lower = (extracted_text or "").lower()

    # Name matching
    name_score = float(fuzz_mod.partial_ratio(student_name.lower(), text_lower)) if student_name and text_lower else 0.0
    name_candidates = extract_name_candidates(extracted_text or "")
    extracted_name = name_candidates[0] if name_candidates else None
    if name_candidates and student_name:
        best_name_score = max(float(fuzz_mod.ratio(student_name.lower(), c.lower())) for c in name_candidates)
        name_score = max(name_score, best_name_score)
    name_score = validate_confidence(name_score)
    if name_score < 60:
        mismatch_flags.append("name_mismatch")

    # Event/title matching
    combined_title = f"{activity_title} {organizer}".strip()
    event_score = float(fuzz_mod.partial_ratio(combined_title.lower(), text_lower)) if combined_title and text_lower else 0.0
    event_candidates = extract_event_candidates(extracted_text or "")
    extracted_event = event_candidates[0] if event_candidates else None
    if event_candidates and activity_title:
        best_event_score = max(float(fuzz_mod.partial_ratio(activity_title.lower(), c.lower())) for c in event_candidates)
        event_score = max(event_score, best_event_score)
    event_score = validate_confidence(event_score)
    if event_score < 50:
        mismatch_flags.append("event_mismatch")

    # Date matching using canonical date normalization
    extracted_dates = extract_dates_from_text(extracted_text or "")
    extracted_date_str = extracted_dates[0] if extracted_dates else None
    date_score = 0.0
    if extracted_dates and activity_date:
        target_date = normalize_date(activity_date)
        date_scores: List[float] = []
        for raw_date in extracted_dates:
            candidates = parse_date_candidates(raw_date)
            if target_date is not None and candidates:
                date_scores.append(100.0 if target_date in candidates else 0.0)
            elif target_date is None and not candidates:
                date_scores.append(float(fuzz_mod.ratio(activity_date, raw_date)))
            else:
                date_scores.append(0.0)
        date_score = max(date_scores) if date_scores else 0.0
    date_score = validate_confidence(date_score)
    if date_score < 50:
        mismatch_flags.append("date_mismatch")

    if not extracted_text or len(extracted_text.strip()) < 10:
        mismatch_flags.append("unreadable_text")

    # Overall confidence (weighted average)
    overall = validate_confidence(name_score * 0.4 + event_score * 0.35 + date_score * 0.25)

    return {
        "match_score_name": name_score,
        "match_score_event": event_score,
        "match_score_date": date_score,
        "overall_confidence": overall,
        "extracted_name": extracted_name,
        "extracted_event": extracted_event,
        "extracted_date": extracted_date_str,
        "mismatch_flags": mismatch_flags,
    }


def _clear_ocr_fields(ocr: OCRResult) -> None:
    """Clear extracted and confidence fields so stale OCR data never persists after errors."""
    ocr.extracted_text = ""
    ocr.extracted_name = None
    ocr.extracted_event = None
    ocr.extracted_date = None
    ocr.match_score_name = None
    ocr.match_score_event = None
    ocr.match_score_date = None
    ocr.overall_confidence = None


def process_certificate(db: Session, activity_id: int) -> OCRResult:
    """Full OCR pipeline: extract text, match scores, validate confidence, save results."""
    activity = db.query(Activity).filter(Activity.id == activity_id).first()
    if not activity:
        raise ValueError(f"Activity {activity_id} not found")

    ocr = db.query(OCRResult).filter(OCRResult.activity_id == activity_id).first()
    if not ocr:
        ocr = OCRResult(activity_id=activity_id, status=OCRStatus.pending, mismatch_flags=[])
        db.add(ocr)
        db.commit()

    try:
        if not activity.proof_file_path:
            _clear_ocr_fields(ocr)
            ocr.error_message = "No proof file attached to activity"
            ocr.mismatch_flags = ["unreadable_text"]
            ocr.status = OCRStatus.failed
            ocr.processed_at = datetime.now(timezone.utc)
            db.commit()
            return ocr

        outcome = extract_proof_text(activity.proof_file_path)

        if outcome.status in (OCRStatus.unavailable, OCRStatus.failed):
            _clear_ocr_fields(ocr)
            ocr.error_message = outcome.error_message
            ocr.mismatch_flags = (
                ["ocr_unavailable"] if outcome.status == OCRStatus.unavailable else ["unreadable_text"]
            )
            ocr.status = outcome.status
            ocr.processed_at = datetime.now(timezone.utc)
            db.commit()
            return ocr

        student = activity.student
        scores = compute_match_scores(
            extracted_text=outcome.text,
            student_name=student.full_name if student else "",
            activity_title=activity.title,
            organizer=activity.organizer,
            activity_date=str(activity.activity_date) if activity.activity_date else "",
        )

        validated_overall = validate_confidence(scores.get("overall_confidence"))
        validated_name = validate_confidence(scores.get("match_score_name"))
        validated_event = validate_confidence(scores.get("match_score_event"))
        validated_date = validate_confidence(scores.get("match_score_date"))

        ocr.extracted_text = outcome.text
        ocr.extracted_name = scores.get("extracted_name")
        ocr.extracted_event = scores.get("extracted_event")
        ocr.extracted_date = scores.get("extracted_date")
        ocr.match_score_name = validated_name
        ocr.match_score_event = validated_event
        ocr.match_score_date = validated_date
        ocr.overall_confidence = validated_overall
        ocr.mismatch_flags = scores.get("mismatch_flags") or []
        ocr.error_message = None
        ocr.status = OCRStatus.done
        ocr.processed_at = datetime.now(timezone.utc)
        db.commit()
        return ocr

    except Exception as exc:
        _clear_ocr_fields(ocr)
        ocr.status = OCRStatus.failed
        ocr.error_message = str(exc)
        ocr.mismatch_flags = ["unreadable_text"]
        ocr.processed_at = datetime.now(timezone.utc)
        db.commit()
        return ocr
