"""Run alongside FastAPI to convert queued recordings with FFmpeg."""
import logging
import os
import shutil
import subprocess
import time
from datetime import timedelta
from pathlib import Path
from uuid import uuid4

import imageio_ffmpeg
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from .auth import utc_now
from .db import engine
from .recordings import Recording, recording_dir

log = logging.getLogger(__name__)


def ffmpeg_binary() -> str:
    return os.getenv("SMART_BOARD_FFMPEG") or shutil.which("ffmpeg") or imageio_ffmpeg.get_ffmpeg_exe()


def convert_video(binary: str, source: Path, target: Path) -> None:
    container = "matroska" if source.suffix == ".webm" else "mov"
    subprocess.run([
        binary, "-nostdin", "-loglevel", "error", "-y",
        "-protocol_whitelist", "file,pipe", "-f", container, "-i", str(source),
        "-map", "0:v:0", "-map", "0:a:0?", "-vf",
        "scale=w='min(1920,iw)':h='min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
        "-c:v", "libx264", "-preset", "fast", "-crf", "23", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-t", "3600", "-threads", "2",
        str(target),
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=900)
    if not target.is_file() or target.stat().st_size < 512:
        raise ValueError("No usable video output")


def process_one(binary: str) -> bool:
    now = utc_now()
    with Session(engine()) as db:
        job = db.execute(text("""
            ;WITH claim AS (
                SELECT TOP (1) * FROM dbo.recordings WITH (UPDLOCK, READPAST, READCOMMITTEDLOCK)
                WHERE state = 'queued' OR (state = 'processing' AND processing_at < :expired)
                ORDER BY created_at
            )
            UPDATE claim SET state = 'processing', processing_at = :now
            OUTPUT inserted.id, inserted.lecture_id, inserted.source_name, inserted.processing_at
        """), {"now": now, "expired": now - timedelta(minutes=20)}).one_or_none()
        db.commit()
    if job is None:
        return False

    directory = recording_dir(job.lecture_id)
    source = directory / Path(job.source_name).name
    output = directory / f"{job.id}-{uuid4().hex}.mp4"
    ready = False
    published = False
    remove_source = False
    try:
        try:
            convert_video(binary, source, output)
            ready = True
        except (subprocess.SubprocessError, OSError, ValueError):
            log.warning("Conversion failed for recording %s", job.id)
        with Session(engine()) as db:
            current = db.scalar(select(Recording).where(Recording.id == job.id)
                                .with_hint(Recording, "WITH (UPDLOCK,HOLDLOCK)", dialect_name="mssql"))
            if not current:
                remove_source = True
            elif current.processing_at == job.processing_at and current.state == "processing":
                current.state = "ready" if ready else "failed"
                current.video_name = output.name if ready else None
                db.commit()
                published = ready
                remove_source = True
    finally:
        if not published:
            output.unlink(missing_ok=True)
        if remove_source:
            source.unlink(missing_ok=True)
    return True


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    binary = ffmpeg_binary()
    log.info("Waiting for Smart Board recordings")
    while True:
        try:
            if process_one(binary):
                continue
        except (SQLAlchemyError, OSError):
            log.exception("Recording worker will retry")
        time.sleep(3)


if __name__ == "__main__":
    main()
