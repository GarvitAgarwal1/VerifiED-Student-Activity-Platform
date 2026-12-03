import enum
from typing import Optional
from sqlalchemy import Column, Integer, String, Boolean, Enum, ForeignKey, DateTime
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
from app.db.base import Base

class UserRole(str, enum.Enum):
    student = "student"
    faculty = "faculty"
    admin = "admin"

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String, nullable=False)
    email = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    role = Column(Enum(UserRole), nullable=False)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True)
    enrollment_no = Column(String, unique=True, index=True, nullable=True)
    year = Column(Integer, nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    department = relationship("Department")
    activities = relationship("Activity", back_populates="student", cascade="all, delete-orphan", passive_deletes=True)
    portfolios = relationship("Portfolio", back_populates="student", cascade="all, delete-orphan", passive_deletes=True)

    @property
    def department_name(self) -> Optional[str]:
        return self.department.name if self.department else None
