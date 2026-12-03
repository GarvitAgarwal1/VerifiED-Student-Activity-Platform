import os
import sys
from typing import Optional

# Ensure backend root is on sys.path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import or_
from sqlalchemy.orm import Session
from app.db.session import SessionLocal, engine
from app.db.base import Base, import_models
from app.models.user import User, UserRole
from app.models.department import Department
from app.core.security import hash_password
from app.services.scoring_service import seed_default_rules


CANONICAL_DEPARTMENTS = [
    ("Computer Science", "CSE"),
    ("Information Tech", "IT"),
    ("Electronics", "ECE"),
    ("Mechanical", "ME"),
    ("CS (AI & Data Science)", "CSE-AIDS"),
    ("Civil Engineering", "CE"),
    ("Electrical Engineering", "EE"),
    ("Chemical Engineering", "CHE"),
    ("Biotechnology", "BT"),
    ("Aerospace Engineering", "AE"),
]


def seed(db: Optional[Session] = None) -> None:
    own_session = db is None
    if own_session:
        import_models()
        Base.metadata.create_all(bind=engine)
        db = SessionLocal()

    try:
        # Create canonical engineering departments idempotently in exact ID order
        for name, code in CANONICAL_DEPARTMENTS:
            d = (
                db.query(Department)
                .filter(or_(Department.code == code, Department.name == name))
                .first()
            )
            if not d:
                d = Department(name=name, code=code)
                db.add(d)
                db.flush()

        db.commit()

        cse_dept = db.query(Department).filter_by(code="CSE").first()
        cse_dept_id = cse_dept.id if cse_dept else None

        # Create demo users idempotently without modifying existing accounts
        if not db.query(User).filter_by(email="admin@demo.com").first():
            db.add(
                User(
                    full_name="Admin User",
                    email="admin@demo.com",
                    password_hash=hash_password("Admin@123"),
                    role=UserRole.admin,
                    is_active=True,
                )
            )

        if not db.query(User).filter_by(email="faculty1@demo.com").first():
            db.add(
                User(
                    full_name="Faculty One",
                    email="faculty1@demo.com",
                    password_hash=hash_password("Faculty@123"),
                    role=UserRole.faculty,
                    department_id=cse_dept_id,
                    is_active=True,
                )
            )

        if not db.query(User).filter_by(email="student1@demo.com").first():
            db.add(
                User(
                    full_name="Student One",
                    email="student1@demo.com",
                    password_hash=hash_password("Student@123"),
                    role=UserRole.student,
                    department_id=cse_dept_id,
                    enrollment_no="ENR001",
                    year=2,
                    is_active=True,
                )
            )

        db.commit()

        # Seed default scoring rules
        seed_default_rules(db)

        if own_session:
            print("Database seeded successfully with demo credentials:")
            print("Admin: admin@demo.com / Admin@123")
            print("Faculty: faculty1@demo.com / Faculty@123")
            print("Student: student1@demo.com / Student@123")

    finally:
        if own_session:
            db.close()


if __name__ == "__main__":
    seed()
