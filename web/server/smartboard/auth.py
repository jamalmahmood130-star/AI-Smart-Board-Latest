import hashlib
import math
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, Security
from fastapi.security import APIKeyCookie
from pwdlib import PasswordHash
from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, field_validator
from sqlalchemy import delete, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .db import database
from .models import LoginLimit, LoginSession, User

router = APIRouter(prefix="/auth", tags=["authentication"])
DB = Annotated[Session, Depends(database)]
COOKIE = "smart_board_session"
cookie_auth = APIKeyCookie(name=COOKIE, auto_error=False)
passwords = PasswordHash.recommended()
dummy_hash = passwords.hash(secrets.token_urlsafe(32))


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        normalized = value.casefold()
        if len(normalized.encode("utf-16-le")) // 2 > 254:
            raise ValueError("Enter a shorter email address.")
        return normalized


class Registration(Credentials):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
    password: str = Field(min_length=12, max_length=128)


class Profile(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    email: str


def rate_limit(db: Session, buckets: list[tuple[str, int]]) -> None:
    now = utc_now()
    retry_after = 0
    for key, limit in buckets:
        bucket = digest(key)
        row = db.execute(
            text("SELECT attempts, window_until FROM dbo.login_limits WITH (UPDLOCK,HOLDLOCK) WHERE bucket = :bucket"),
            {"bucket": bucket},
        ).one_or_none()
        if row is None:
            db.add(LoginLimit(bucket=bucket, attempts=1, window_until=now + timedelta(minutes=10)))
            db.flush()
        elif row.window_until <= now:
            entry = db.get(LoginLimit, bucket)
            entry.attempts = 1
            entry.window_until = now + timedelta(minutes=10)
        elif row.attempts >= limit:
            retry_after = max(retry_after, math.ceil((row.window_until - now).total_seconds()))
            break
        else:
            entry = db.get(LoginLimit, bucket)
            entry.attempts += 1
    db.commit()
    if retry_after:
        raise HTTPException(429, "Too many attempts. Wait a few minutes and try again.",
                            headers={"Retry-After": str(retry_after)})


def start_session(request: Request, response: Response, db: Session, user: User) -> None:
    lifetime = min(60, max(5, int(os.getenv("SMART_BOARD_SESSION_MINUTES", "30"))))
    token = secrets.token_urlsafe(32)
    now = utc_now()
    # Bound maintenance work per successful login.
    db.execute(text("DELETE TOP (100) FROM dbo.login_sessions WHERE expires_at <= :now"), {"now": now})
    db.execute(text("DELETE TOP (100) FROM dbo.login_limits WHERE window_until <= :now"), {"now": now})
    previous = request.cookies.get(COOKIE)
    if previous:
        db.execute(delete(LoginSession).where(LoginSession.token_hash == digest(previous)))
    db.add(LoginSession(token_hash=digest(token), user_id=user.id, expires_at=now + timedelta(minutes=lifetime)))
    db.commit()
    response.set_cookie(
        COOKIE, token, max_age=lifetime * 60, httponly=True, samesite="lax",
        secure=os.getenv("SMART_BOARD_SECURE_COOKIE", "true").lower() == "true",
        path="/api",
    )


def current_user(db: DB, token: Annotated[str | None, Security(cookie_auth)]) -> User:
    if token and len(token) == 43:
        user = db.scalar(
            select(User)
            .join(LoginSession, LoginSession.user_id == User.id)
            .where(LoginSession.token_hash == digest(token), LoginSession.expires_at > utc_now())
        )
        if user:
            return user
    raise HTTPException(401, "Sign in to continue.")


Instructor = Annotated[User, Depends(current_user)]


@router.post("/register", status_code=201, response_model=Profile)
def register(form: Registration, request: Request, response: Response, db: DB):
    address = request.client.host if request.client else "unknown"
    rate_limit(db, [(f"register-ip:{address}", 12)])
    user = User(email=form.email, name=form.name, password_hash=passwords.hash(form.password), created_at=utc_now())
    db.add(user)
    try:
        db.flush()
    except IntegrityError as error:
        db.rollback()
        if db.scalar(select(User.id).where(User.email == form.email)) is None:
            raise
        raise HTTPException(409, "This email already has an account. Try signing in.") from error
    start_session(request, response, db, user)
    return user


@router.post("/login", response_model=Profile)
def login(form: Credentials, request: Request, response: Response, db: DB):
    address = request.client.host if request.client else "unknown"
    rate_limit(db, [(f"login-ip:{address}", 25), (f"login-account:{form.email}", 6)])
    user = db.scalar(select(User).where(User.email == form.email))
    valid = passwords.verify(form.password, user.password_hash if user else dummy_hash)
    if not user or not valid:
        raise HTTPException(401, "Check your email and password, then try again.")
    start_session(request, response, db, user)
    return user


@router.get("/me", response_model=Profile)
def me(user: Instructor):
    return user


@router.post("/logout", status_code=204)
def logout(response: Response, db: DB, token: Annotated[str | None, Cookie(alias=COOKIE)] = None):
    if token and len(token) == 43:
        db.execute(delete(LoginSession).where(LoginSession.token_hash == digest(token)))
        db.commit()
    response.delete_cookie(COOKIE, path="/api")
