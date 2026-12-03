import atexit
import os
import shutil
import sys
import tempfile

# Ensure backend root is importable
_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

# Isolate test bootstrap BEFORE importing app.core.config / app.main
_TEST_TMP_DIR = tempfile.mkdtemp(prefix="verified_test_")
atexit.register(shutil.rmtree, _TEST_TMP_DIR, ignore_errors=True)

os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(_TEST_TMP_DIR, 'bootstrap.db')}"
os.environ["UPLOAD_DIR"] = os.path.join(_TEST_TMP_DIR, "uploads")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base, import_models
import app.db.session as db_session_module
import app.tasks.background_tasks as background_tasks_module
from app.db.session import get_db
from app.main import app
from scripts.seed import seed

test_engine = create_engine(
    "sqlite:///:memory:",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)


@event.listens_for(test_engine, "connect")
def _set_test_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


@pytest.fixture(scope="function")
def db_session():
    import_models()
    Base.metadata.create_all(bind=test_engine)
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=test_engine)


@pytest.fixture(scope="function")
def client(db_session, monkeypatch):
    def _override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = _override_get_db
    monkeypatch.setattr(db_session_module, "SessionLocal", TestingSessionLocal)
    monkeypatch.setattr(background_tasks_module, "SessionLocal", TestingSessionLocal)

    with TestClient(app) as c:
        yield c

    app.dependency_overrides.clear()


@pytest.fixture(scope="function")
def seeded_db(db_session):
    seed(db=db_session)
    return db_session


def get_auth_headers(client: TestClient, email: str, password: str) -> dict:
    resp = client.post(
        "/api/v1/auth/login",
        data={"username": email, "password": password},
    )
    assert resp.status_code == 200, f"Login failed for {email}: {resp.text}"
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="function")
def admin_headers(client, seeded_db):
    return get_auth_headers(client, "admin@demo.com", "Admin@123")


@pytest.fixture(scope="function")
def faculty_headers(client, seeded_db):
    return get_auth_headers(client, "faculty1@demo.com", "Faculty@123")


@pytest.fixture(scope="function")
def student_headers(client, seeded_db):
    return get_auth_headers(client, "student1@demo.com", "Student@123")
