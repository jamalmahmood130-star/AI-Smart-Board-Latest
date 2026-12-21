from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, Unicode
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


class User(Base):
    __tablename__ = "users"
    __table_args__ = {"schema": "dbo"}

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(Unicode(254), unique=True)
    name: Mapped[str] = mapped_column(Unicode(100))
    password_hash: Mapped[str] = mapped_column(Unicode(255))
    created_at: Mapped[datetime] = mapped_column(DateTime)


class LoginSession(Base):
    __tablename__ = "login_sessions"
    __table_args__ = {"schema": "dbo"}

    token_hash: Mapped[str] = mapped_column(Unicode(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("dbo.users.id", ondelete="CASCADE"))
    expires_at: Mapped[datetime] = mapped_column(DateTime)


class LoginLimit(Base):
    __tablename__ = "login_limits"
    __table_args__ = {"schema": "dbo"}

    bucket: Mapped[str] = mapped_column(Unicode(64), primary_key=True)
    window_until: Mapped[datetime] = mapped_column(DateTime)
    attempts: Mapped[int] = mapped_column(Integer)
