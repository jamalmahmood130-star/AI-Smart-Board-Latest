import os
import subprocess
from datetime import timedelta
from io import BytesIO
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import delete

from smartboard.auth import COOKIE, digest, utc_now
from smartboard.db import database
from smartboard.main import app
from smartboard.models import LoginSession, User
from smartboard.recording_worker import ffmpeg_binary, process_one

HEADERS = {"X-Smart-Board": "1"}


def test_request_validation(monkeypatch):
    monkeypatch.setitem(app.dependency_overrides, database, lambda: None)
    with TestClient(app) as client:
        response = client.post("/api/auth/register", headers=HEADERS, json={
            "email": "invalid", "name": " ", "password": "short"
        })
        assert response.status_code == 422
        assert set(response.json()["fields"]) == {"name", "email", "password"}
        assert client.post("/api/auth/logout").status_code == 403


@pytest.fixture
def sql_server(monkeypatch):
    dsn = os.getenv("SMART_BOARD_TEST_ODBC")
    if not dsn:
        pytest.skip("Set SMART_BOARD_TEST_ODBC to an isolated SQL Server test database.")
    from smartboard.db import engine
    monkeypatch.setenv("SMART_BOARD_ODBC", dsn)
    monkeypatch.setenv("SMART_BOARD_SECURE_COOKIE", "true")
    engine.cache_clear()
    yield
    engine().dispose()
    engine.cache_clear()


@pytest.mark.usefixtures("sql_server")
def test_registration_login_logout_and_throttling():
    unique = uuid4().hex
    email = f"{unique}@example.com"
    form = {"email": email, "password": "long test password"}
    with TestClient(app, base_url="https://board.test", client=(f"test-{unique}", 12345)) as client:
        try:
            assert client.get("/api/auth/me").status_code == 401
            created = client.post("/api/auth/register", headers=HEADERS, json={**form, "name": "Teacher"})
            assert created.status_code == 201, created.text
            cookie = created.headers["set-cookie"]
            assert all(flag in cookie for flag in ("HttpOnly", "Secure", "SameSite=lax", "Max-Age=1800"))
            assert client.get("/api/auth/me").json() == created.json()
            with next(database()) as db:
                user = db.get(User, created.json()["id"])
                assert user.password_hash.startswith("$argon2id$")
                assert db.get(LoginSession, digest(client.cookies[COOKIE])) is not None
            duplicate = client.post("/api/auth/register", headers=HEADERS, json={**form, "name": "Teacher"})
            assert duplicate.status_code == 409
            assert client.post("/api/auth/logout", headers=HEADERS).status_code == 204
            assert client.get("/api/auth/me").status_code == 401
            assert client.post("/api/auth/login", headers=HEADERS, json=form).status_code == 200
            for _ in range(5):
                rejected = client.post("/api/auth/login", headers=HEADERS, json={**form, "password": "incorrect"})
                assert rejected.status_code == 401
            limited = client.post("/api/auth/login", headers=HEADERS, json=form)
            assert limited.status_code == 429
            assert int(limited.headers["Retry-After"]) > 0
            with next(database()) as db:
                stored = db.get(LoginSession, digest(client.cookies[COOKIE]))
                stored.expires_at = utc_now() - timedelta(seconds=1)
                db.commit()
            assert client.get("/api/auth/me").status_code == 401
        finally:
            with next(database()) as db:
                db.execute(delete(User).where(User.email == email))
                db.commit()


@pytest.mark.usefixtures("sql_server")
def test_lecture_pages_revision_and_ownership(tmp_path, monkeypatch):
    monkeypatch.setenv("SMART_BOARD_STORAGE", str(tmp_path))
    unique = uuid4().hex
    emails = [f"{unique}-{n}@example.com" for n in (1, 2)]
    clients = [TestClient(app, base_url="https://board.test", client=(f"{unique}-{n}", 12345)) for n in (1, 2)]
    owner, other = clients
    try:
        for client, email in zip(clients, emails):
            assert client.post("/api/auth/register", headers=HEADERS, json={
                "email": email, "password": "long test password", "name": "Teacher"
            }).status_code == 201
        created = owner.post("/api/lectures", headers=HEADERS, json={"title": "Motion", "subject": "Physics"})
        assert created.status_code == 201, created.text
        path = "/api/lectures/" + created.json()["id"]
        assert owner.get("/api/lectures").json()[0]["title"] == "Motion"
        assert other.get("/api/lectures").json() == []
        assert other.get(path).status_code == 404
        board = {"schema": {"schemaVersion": 2}, "store": {
            "user:teacher": {"id": "user:teacher", "typeName": "user"},
            "page:a": {"id": "page:a", "typeName": "page", "index": "a1", "name": "Start"},
            "page:b": {"id": "page:b", "typeName": "page", "index": "a2", "name": "Practice"},
            "shape:c": {"id": "shape:c", "typeName": "shape", "parentId": "page:b"},
        }}
        assert other.put(path + "/board", headers=HEADERS, json={"revision": 0, "document": board}).status_code == 404
        saved = owner.put(path + "/board", headers=HEADERS, json={"revision": 0, "document": board})
        assert saved.status_code == 200, saved.text
        saved_board = owner.get(path)
        assert saved_board.status_code == 200, saved_board.text
        assert saved_board.json()["document"] == board
        assert saved_board.json()["revision"] == 1
        assert owner.put(path + "/board", headers=HEADERS, json={"revision": 0, "document": board}).status_code == 409
        file_path = path + "/files"
        invalid = owner.post(file_path, headers=HEADERS, files={"file": ("note.png", b"invalid", "image/png")})
        assert invalid.status_code == 415
        png = BytesIO()
        Image.new("RGB", (12, 12), "white").save(png, "PNG")
        uploaded = owner.post(file_path, headers=HEADERS, files={"file": ("note.png", png.getvalue(), "image/png")})
        assert uploaded.status_code == 201, uploaded.text
        image_url = file_path + "/" + uploaded.json()["id"]
        assert owner.get(image_url).content == png.getvalue()
        assert other.get(image_url).status_code == 404
        from smartboard import recognition
        recognition_path = path + "/recognition"
        ink = {"file": ("ink.png", png.getvalue(), "image/png")}
        assert other.post(recognition_path, headers=HEADERS, files=ink).status_code == 404
        monkeypatch.delenv("GEMINI_API_KEY", raising=False)
        assert owner.post(recognition_path, headers=HEADERS, files=ink).status_code == 503

        async def mock_recognition(_request, contents, _instructions, schema):
            assert "Physics" in contents[0]
            return schema(text="F = ma", latex=r"F = ma", uncertain=False, notes="")

        monkeypatch.setattr(recognition, "structured_response", mock_recognition)
        recognized = owner.post(recognition_path, headers=HEADERS, files=ink)
        assert recognized.json() == {"text": "F = ma", "latex": "F = ma", "uncertain": False, "notes": ""}
        from smartboard import assistant
        assistant_path = path + "/assistant"
        prompt = {"kind": "diagram", "prompt": "A falling object"}
        assert other.post(assistant_path, headers=HEADERS, json=prompt).status_code == 404
        assert owner.post(assistant_path, headers=HEADERS, json={**prompt, "kind": "other"}).status_code == 422
        assert owner.post(assistant_path, headers=HEADERS, json=prompt).status_code == 503

        async def mock_assistant(_request, contents, _instructions, schema):
            assert "Physics" in contents and "A falling object" in contents
            return schema(text="Draw the downward weight arrow.", uncertain=False, diagram_nodes=["Mass", "Weight"])

        monkeypatch.setattr(assistant, "structured_response", mock_assistant)
        suggestion = owner.post(assistant_path, headers=HEADERS, json=prompt)
        assert suggestion.status_code == 200
        assert suggestion.json()["diagram_nodes"] == ["Mass", "Weight"]
        chemistry = path + "/chemistry"
        assert other.get(chemistry + "/elements").status_code == 404
        elements = owner.get(chemistry + "/elements").json()
        assert len(elements) == 118 and elements[7]["symbol"] == "O"
        invalid_smiles = owner.post(chemistry + "/molecule", headers=HEADERS, json={"smiles": "xyz"})
        assert invalid_smiles.status_code == 422
        water = owner.post(chemistry + "/molecule", headers=HEADERS, json={"smiles": "O"})
        assert water.status_code == 200, water.text
        assert water.json()["formula"] == "H2O"
        assert "V2000" in water.json()["molblock"]
        assert water.json()["image_base64"].startswith("iVBOR")
        ffmpeg = ffmpeg_binary()
        video = tmp_path / "source.mp4"
        subprocess.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
                        "-f", "lavfi", "-i", "color=blue:size=160x120:rate=10",
                        "-f", "lavfi", "-i", "sine=frequency=440", "-t", "0.8",
                        "-c:v", "libx264", "-c:a", "aac", str(video)], check=True)
        rec = owner.post(path + "/recordings", headers=HEADERS,
                         files={"file": ("lesson.mp4", video.read_bytes(), "video/mp4")})
        assert rec.status_code == 202, rec.text
        recording_path = path + "/recordings/" + rec.json()["id"]
        assert process_one(ffmpeg)
        assert owner.get(recording_path).json()["state"] == "ready"
        assert other.get(recording_path + "/video").status_code == 404
        mp4 = owner.get(recording_path + "/video")
        assert mp4.status_code == 200 and mp4.content[4:8] == b"ftyp"
        transcript = owner.put(recording_path + "/transcript", headers=HEADERS, json={"transcript": "Motion lesson"})
        assert transcript.status_code == 200
        assert owner.get(recording_path + "/transcript").text == "Motion lesson"
        assert owner.delete(recording_path, headers=HEADERS).status_code == 204
        assert other.delete(path, headers=HEADERS).status_code == 404
        assert owner.delete(path, headers=HEADERS).status_code == 204
        assert owner.get(path).status_code == 404
    finally:
        for client in clients:
            client.close()
        with next(database()) as db:
            db.execute(delete(User).where(User.email.in_(emails)))
            db.commit()
