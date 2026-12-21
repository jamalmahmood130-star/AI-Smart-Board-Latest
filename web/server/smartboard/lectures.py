import json
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, JsonValue, StringConstraints
from sqlalchemy import DateTime, ForeignKey, Integer, Unicode, UnicodeText, delete, select, update
from sqlalchemy.orm import Mapped, mapped_column

from .auth import DB, Instructor, utc_now
from .db import Base
from .storage import remove_lecture_storage

router = APIRouter(prefix="/lectures", tags=["lectures"])
Subject = Literal["Maths", "Physics", "Chemistry", "Biology"]


class Lecture(Base):
    __tablename__ = "lectures"
    __table_args__ = {"schema": "dbo"}

    id: Mapped[str] = mapped_column(Unicode(36), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("dbo.users.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(Unicode(160))
    subject: Mapped[str] = mapped_column(Unicode(20))
    revision: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime)
    updated_at: Mapped[datetime] = mapped_column(DateTime)


class LecturePage(Base):
    __tablename__ = "lecture_pages"
    __table_args__ = {"schema": "dbo"}

    lecture_id: Mapped[str] = mapped_column(ForeignKey("dbo.lectures.id", ondelete="CASCADE"), primary_key=True)
    page_id: Mapped[str] = mapped_column(Unicode(128), primary_key=True)
    position: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(Unicode(120))
    document_json: Mapped[str] = mapped_column(UnicodeText)


class NewLecture(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    subject: Subject


class LectureSummary(NewLecture):
    model_config = ConfigDict(from_attributes=True)

    id: str
    revision: int
    updated_at: datetime


class BoardDocument(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_: dict[str, JsonValue] = Field(alias="schema")
    store: dict[str, dict[str, JsonValue]] = Field(max_length=20000)


class BoardUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    revision: int = Field(ge=0, le=2147483646)
    document: BoardDocument


class BoardRevision(BaseModel):
    revision: int


class LectureDetail(LectureSummary):
    document: BoardDocument | None


def owned_lecture(db: DB, user: Instructor, lecture_id: UUID) -> Lecture:
    lecture = db.scalar(select(Lecture).where(Lecture.id == str(lecture_id), Lecture.user_id == user.id))
    if lecture is None:
        raise HTTPException(404, "This lecture is unavailable. Return to your lecture list.")
    return lecture


def divide_document(document: BoardDocument) -> list[tuple[str, str, str]]:
    records = document.store
    if any(len(key) > 128 or key != record.get("id") for key, record in records.items()):
        raise HTTPException(422, "Some board records are invalid.")
    pages = [(key, record) for key, record in records.items() if record.get("typeName") == "page"]
    if not 1 <= len(pages) <= 40 or any(
        not isinstance(record.get("index"), str) or not isinstance(record.get("name"), str)
        for _, record in pages
    ):
        raise HTTPException(422, "A lecture needs between 1 and 40 named board pages.")
    pages.sort(key=lambda item: item[1]["index"])
    page_ids = {key for key, _ in pages}
    buckets = {key: {} for key in page_ids}
    first_page = pages[0][0]
    owners: dict[str, str] = {}

    def shape_page(shape_id: str) -> str:
        path: set[str] = set()
        while shape_id not in page_ids and shape_id not in owners:
            shape = records.get(shape_id, {})
            parent = shape.get("parentId")
            if shape_id in path or shape.get("typeName") != "shape" or not isinstance(parent, str):
                raise HTTPException(422, "A board object is missing its page.")
            path.add(shape_id)
            shape_id = parent
        page_id = owners.get(shape_id, shape_id)
        owners.update(dict.fromkeys(path, page_id))
        return page_id

    for key, record in records.items():
        kind = record.get("typeName")
        if kind == "page":
            page_id = key
        elif kind == "shape":
            page_id = shape_page(key)
        elif kind == "binding":
            source = record.get("fromId")
            if not isinstance(source, str):
                raise HTTPException(422, "A board connection is missing its source.")
            page_id = shape_page(source)
        elif kind in ("document", "asset", "user", "library", "library-item", "library-item-content",
                      "comment-thread", "comment", "comment-reaction"):
            page_id = first_page
        else:
            raise HTTPException(422, "Some board records are unsupported.")
        buckets[page_id][key] = record

    chunks = []
    total_size = 0
    for key, record in pages:
        chunk = {"store": buckets[key]}
        if key == first_page:
            chunk["schema"] = document.schema_
        encoded = json.dumps(chunk, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
        total_size += len(encoded)
        chunks.append((key, record["name"][:60], encoded))
    if total_size > 6 * 1024 * 1024:
        raise HTTPException(413, "This lecture is too large to save. Remove a large item and try again.")
    return chunks


@router.get("", response_model=list[LectureSummary])
def list_lectures(db: DB, user: Instructor, offset: Annotated[int, Query(ge=0, le=100000)] = 0):
    return db.scalars(
        select(Lecture).where(Lecture.user_id == user.id).order_by(Lecture.updated_at.desc(), Lecture.id)
        .offset(offset).limit(50)
    ).all()


@router.post("", status_code=201, response_model=LectureSummary)
def create_lecture(form: NewLecture, db: DB, user: Instructor):
    now = utc_now()
    lecture = Lecture(id=str(uuid4()), user_id=user.id, revision=0,
                      created_at=now, updated_at=now, **form.model_dump())
    db.add(lecture)
    db.commit()
    return lecture


@router.get("/{lecture_id}", response_model=LectureDetail)
def load_lecture(lecture_id: UUID, db: DB, user: Instructor):
    # A single statement reads the snapshot and revision together.
    rows = db.execute(
        select(Lecture, LecturePage.document_json).outerjoin(LecturePage, LecturePage.lecture_id == Lecture.id)
        .where(Lecture.id == str(lecture_id), Lecture.user_id == user.id)
        .order_by(LecturePage.position)
        .with_hint(Lecture, "WITH (HOLDLOCK)", dialect_name="mssql")
    ).all()
    if not rows:
        raise HTTPException(404, "This lecture is unavailable. Return to your lecture list.")
    summary = LectureSummary.model_validate(rows[0][0]).model_dump()
    chunks = [json.loads(row.document_json) for row in rows if row.document_json]
    if not chunks:
        return LectureDetail(**summary, document=None)
    records = {key: value for chunk in chunks for key, value in chunk["store"].items()}
    return LectureDetail(**summary, document=BoardDocument(schema=chunks[0]["schema"], store=records))


@router.put("/{lecture_id}/board", response_model=BoardRevision)
def save_board(lecture_id: UUID, form: BoardUpdate, db: DB, user: Instructor):
    lecture = owned_lecture(db, user, lecture_id)
    chunks = divide_document(form.document)
    revision = form.revision + 1
    saved = db.execute(
        update(Lecture).where(Lecture.id == lecture.id, Lecture.user_id == user.id, Lecture.revision == form.revision)
        .values(revision=revision, updated_at=utc_now())
    )
    if saved.rowcount != 1:
        raise HTTPException(409, "This lecture changed in another tab. Keep this tab open and review the saved version in your lecture list.")
    db.execute(delete(LecturePage).where(LecturePage.lecture_id == lecture.id))
    db.add_all(LecturePage(lecture_id=lecture.id, page_id=key, position=position, title=title, document_json=chunk)
               for position, (key, title, chunk) in enumerate(chunks))
    db.commit()
    return BoardRevision(revision=revision)


@router.delete("/{lecture_id}", status_code=204)
def remove_lecture(lecture_id: UUID, db: DB, user: Instructor):
    lecture = owned_lecture(db, user, lecture_id)
    db.delete(lecture)
    db.commit()
    remove_lecture_storage(lecture.id)
