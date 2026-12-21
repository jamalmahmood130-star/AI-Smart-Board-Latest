from datetime import datetime
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, PlainTextResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import DateTime, ForeignKey, Unicode, UnicodeText, select
from sqlalchemy.orm import Mapped, mapped_column

from .auth import DB, Instructor, utc_now
from .db import Base
from .lectures import owned_lecture
from .storage import lecture_folder

router = APIRouter(prefix="/lectures/{lecture_id}/recordings", tags=["recordings"])
MAX_RECORDING_SIZE = 120 * 1024 * 1024


class Recording(Base):
    __tablename__ = "recordings"
    __table_args__ = {"schema": "dbo"}

    id: Mapped[str] = mapped_column(Unicode(36), primary_key=True)
    lecture_id: Mapped[str] = mapped_column(ForeignKey("dbo.lectures.id", ondelete="CASCADE"))
    state: Mapped[str] = mapped_column(Unicode(20))
    source_name: Mapped[str] = mapped_column(Unicode(100))
    video_name: Mapped[str | None] = mapped_column(Unicode(100))
    transcript: Mapped[str | None] = mapped_column(UnicodeText)
    created_at: Mapped[datetime] = mapped_column(DateTime)
    processing_at: Mapped[datetime | None] = mapped_column(DateTime)


class RecordingDetails(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    state: Literal["queued", "processing", "ready", "failed"]
    transcript: str | None
    created_at: datetime


class TranscriptUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    transcript: str = Field(max_length=12000)


def recording_dir(lecture_id: str) -> Path:
    return lecture_folder(lecture_id) / "recordings"


def get_recording(lecture_id: UUID, recording_id: UUID, db: DB, user: Instructor) -> Recording:
    lecture = owned_lecture(db, user, lecture_id)
    result = db.scalar(select(Recording).where(Recording.id == str(recording_id), Recording.lecture_id == lecture.id))
    if not result:
        raise HTTPException(404, "This recording is unavailable. Return to your recordings list.")
    return result


@router.get("", response_model=list[RecordingDetails])
def list_recordings(lecture_id: UUID, db: DB, user: Instructor):
    lecture = owned_lecture(db, user, lecture_id)
    return db.scalars(select(Recording).where(Recording.lecture_id == lecture.id)
                      .order_by(Recording.created_at.desc())).all()


@router.post("", status_code=202, response_model=RecordingDetails)
def upload_recording(lecture_id: UUID, db: DB, user: Instructor, file: Annotated[UploadFile, File()]):
    lecture = owned_lecture(db, user, lecture_id)
    if not file.size or file.size > MAX_RECORDING_SIZE:
        raise HTTPException(413, "Record a shorter clip. The upload limit is 120 MB.")
    header = file.file.read(12)
    file.file.seek(0)
    media_type = (file.content_type or "").split(";", 1)[0]
    if media_type == "video/webm" and header.startswith(bytes.fromhex("1a45dfa3")):
        suffix = ".webm"
    elif media_type == "video/mp4" and header[4:8] == b"ftyp":
        suffix = ".mp4"
    else:
        raise HTTPException(415, "Use a WebM or MP4 screen recording.")
    ident = str(uuid4())
    recording = Recording(id=ident, lecture_id=lecture.id, state="queued", source_name=ident + suffix,
                          created_at=utc_now())
    directory = recording_dir(lecture.id)
    path = directory / recording.source_name
    try:
        directory.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as target:
            while chunk := file.file.read(1024 * 1024):
                target.write(chunk)
        db.add(recording)
        db.commit()
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return recording


@router.get("/{recording_id}", response_model=RecordingDetails)
def recording_status(lecture_id: UUID, recording_id: UUID, db: DB, user: Instructor):
    return get_recording(lecture_id, recording_id, db, user)


@router.get("/{recording_id}/video")
def download_recording(lecture_id: UUID, recording_id: UUID, db: DB, user: Instructor):
    recording = get_recording(lecture_id, recording_id, db, user)
    if recording.state != "ready" or not recording.video_name:
        raise HTTPException(409, "The video is still being prepared or processing failed.")
    path = recording_dir(recording.lecture_id) / Path(recording.video_name).name
    if not path.is_file():
        raise HTTPException(404, "This video could not be found.")
    return FileResponse(path, media_type="video/mp4", filename="lecture-recording.mp4")


@router.put("/{recording_id}/transcript", response_model=RecordingDetails)
def save_transcript(lecture_id: UUID, recording_id: UUID, form: TranscriptUpdate, db: DB, user: Instructor):
    recording = get_recording(lecture_id, recording_id, db, user)
    recording.transcript = form.transcript.strip() or None
    db.commit()
    return recording


@router.get("/{recording_id}/transcript", response_class=PlainTextResponse)
def download_transcript(lecture_id: UUID, recording_id: UUID, db: DB, user: Instructor):
    recording = get_recording(lecture_id, recording_id, db, user)
    if not recording.transcript:
        raise HTTPException(404, "This video does not have a transcript yet.")
    return PlainTextResponse(recording.transcript, headers={"Content-Disposition": "attachment; filename=lecture-transcript.txt"})


@router.delete("/{recording_id}", status_code=204)
def delete_recording(lecture_id: UUID, recording_id: UUID, db: DB, user: Instructor):
    recording = get_recording(lecture_id, recording_id, db, user)
    directory = recording_dir(recording.lecture_id)
    paths = [directory / Path(recording.source_name).name]
    if recording.video_name:
        paths.append(directory / Path(recording.video_name).name)
    db.delete(recording)
    db.commit()
    for path in paths:
        try:
            path.unlink(missing_ok=True)
        except OSError:
            # A running worker closes and removes cancelled recording sources.
            pass
