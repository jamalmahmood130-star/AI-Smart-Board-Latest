import os
from collections.abc import Iterator
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.engine import URL
from sqlalchemy.orm import DeclarativeBase, Session

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


class Base(DeclarativeBase):
    pass


@lru_cache
def engine():
    connection = os.environ.get("SMART_BOARD_ODBC")
    if not connection:
        raise RuntimeError("Set SMART_BOARD_ODBC in the server environment.")
    return create_engine(
        URL.create("mssql+pyodbc", query={"odbc_connect": connection}),
        pool_pre_ping=True,
        connect_args={"timeout": 5},
    )


def database() -> Iterator[Session]:
    with Session(engine(), expire_on_commit=False) as session:
        yield session
