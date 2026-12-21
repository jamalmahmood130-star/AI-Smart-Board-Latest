import logging
import os
from pathlib import Path
from shutil import rmtree

log = logging.getLogger(__name__)
DEFAULT_STORAGE = Path(__file__).resolve().parents[1] / "storage"


def lecture_folder(lecture_id: str) -> Path:
    root = Path(os.getenv("SMART_BOARD_STORAGE", str(DEFAULT_STORAGE))).resolve()
    return root / lecture_id


def remove_lecture_storage(lecture_id: str) -> None:
    try:
        rmtree(lecture_folder(lecture_id))
    except FileNotFoundError:
        pass
    except OSError:
        log.exception("Could not remove storage for deleted lecture %s", lecture_id)
