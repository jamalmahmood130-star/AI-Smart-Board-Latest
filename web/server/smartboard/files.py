from datetime import datetime
from pathlib import Path
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict
from sqlalchemy import BigInteger, DateTime, ForeignKey, Unicode, select
from sqlalchemy.orm import Mapped, mapped_column

from .auth import DB, Instructor, utc_now
from .db import Base
from .lectures import owned_lecture
from .storage import lecture_folder

router = APIRouter(prefix="/lectures/{lecture_id}/files", tags=["files"])
MAX_FILE_SIZE = 15 * 1024 * 1024
FILE_TYPES = {"application/pdf": ".pdf", "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}
IMAGE_TYPES = {"image/png": "PNG", "image/jpeg": "JPEG", "image/webp": "WEBP"}


class UploadedFile(Base):
    __tablename__ = "uploaded_files"
    __table_args__ = {"schema": "dbo"}

    id: Mapped[str] = mapped_column(Unicode(36), primary_key=True)
    lecture_id: Mapped[str] = mapped_column(ForeignKey("dbo.lectures.id", ondelete="CASCADE"))
    original_name: Mapped[str] = mapped_column(Unicode(255))
    media_type: Mapped[str] = mapped_column(Unicode(100))
    stored_name: Mapped[str] = mapped_column(Unicode(100))
    byte_count: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime)


class FileDetails(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    original_name: str
    media_type: str
    byte_count: int


def validate_upload(upload: UploadFile, media_type: str) -> None:
    try:
        if media_type == "application/pdf":
            if not upload.file.read(8).startswith(b"%PDF-"):
                raise ValueError("Invalid PDF header")
        else:
            with Image.open(upload.file) as image:
                if image.format != IMAGE_TYPES[media_type] or image.width * image.height > 24_000_000:
                    raise ValueError("Invalid image type or dimensions")
                image.verify()
    except (OSError, ValueError, SyntaxError, UnidentifiedImageError, Image.DecompressionBombError) as error:
        raise HTTPException(415, "This file is damaged or has an unsupported format. Try a PDF, PNG, JPEG or WebP.") from error
    upload.file.seek(0)


@router.get("", response_model=list[FileDetails])
def list_files(lecture_id: UUID, db: DB, user: Instructor):
    lecture = owned_lecture(db, user, lecture_id)
    return db.scalars(select(UploadedFile).where(UploadedFile.lecture_id == lecture.id)
                      .order_by(UploadedFile.created_at.desc())).all()


@router.post("", status_code=201, response_model=FileDetails)
def upload_file(lecture_id: UUID, db: DB, user: Instructor, file: Annotated[UploadFile, File()]):
    lecture = owned_lecture(db, user, lecture_id)
    media_type = file.content_type or ""
    if media_type not in FILE_TYPES:
        raise HTTPException(415, "Choose a PDF, PNG, JPEG or WebP file.")
    if file.size is None or not 0 < file.size <= MAX_FILE_SIZE:
        raise HTTPException(413, "Choose a file between 1 byte and 15 MB.")
    validate_upload(file, media_type)
    file_id = str(uuid4())
    filename = (file.filename or "Class notes").replace("\\", "/").split("/")[-1]
    filename = "".join(char for char in filename if char.isprintable())[:120] or "Class notes"
    saved = UploadedFile(id=file_id, lecture_id=lecture.id, original_name=filename, media_type=media_type,
                         stored_name=file_id + FILE_TYPES[media_type], byte_count=file.size, created_at=utc_now())
    directory = lecture_folder(lecture.id) / "uploads"
    path = directory / saved.stored_name
    try:
        directory.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as target:
            while chunk := file.file.read(256 * 1024):
                target.write(chunk)
        db.add(saved)
        db.commit()
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return saved


@router.get("/{file_id}")
def read_file(lecture_id: UUID, file_id: UUID, db: DB, user: Instructor):
    lecture = owned_lecture(db, user, lecture_id)
    file = db.scalar(select(UploadedFile).where(UploadedFile.id == str(file_id), UploadedFile.lecture_id == lecture.id))
    if file:
        path = lecture_folder(lecture.id) / "uploads" / Path(file.stored_name).name
        if path.is_file():
            return FileResponse(path, media_type=file.media_type, filename=file.original_name,
                                content_disposition_type="attachment" if file.media_type == "application/pdf" else "inline")
    raise HTTPException(404, "This file is unavailable. Try uploading it again.")
