import io
import json
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import routes.ideas as ideas_module
from app import create_app


@pytest.fixture
def idea_client(monkeypatch, tmp_path):
    users = {
        1: {"user_id": 1, "full_name": "Student One"},
        2: {"user_id": 2, "full_name": "Student Two"},
    }
    ideas = {}
    next_id = 1

    def row_for(idea):
        return {
            **idea,
            "tags": json.dumps(idea["tags"]),
            "student_name": users[idea["user_id"]]["full_name"],
        }

    class FakeCursor:
        def __init__(self):
            self.lastrowid = None
            self.rowcount = 0
            self._rows = []

        def execute(self, query, params=()):
            nonlocal next_id
            sql = " ".join(query.lower().split())
            params = tuple(params or ())

            if sql.startswith("select") and "where i.idea_id = %s" in sql:
                idea = ideas.get(params[0])
                self._rows = [row_for(idea)] if idea else []
            elif sql.startswith("select") and "where i.user_id = %s" in sql:
                self._rows = [
                    row_for(idea)
                    for idea in sorted(ideas.values(), key=lambda item: item["idea_id"], reverse=True)
                    if idea["user_id"] == params[0]
                ]
            elif sql.startswith("select"):
                self._rows = [
                    row_for(idea)
                    for idea in sorted(ideas.values(), key=lambda item: item["idea_id"], reverse=True)
                ]
            elif sql.startswith("insert into ideas"):
                user_id, title, description, category, tags, attachment_path = params
                idea_id = next_id
                next_id += 1
                self.lastrowid = idea_id
                ideas[idea_id] = {
                    "idea_id": idea_id,
                    "user_id": user_id,
                    "title": title,
                    "description": description,
                    "category": category,
                    "tags": json.loads(tags),
                    "attachment_path": attachment_path,
                    "status": "Pending",
                    "created_at": "2026-11-05T00:00:00",
                    "updated_at": "2026-11-05T00:00:00",
                }
                self.rowcount = 1
                self._rows = []
            elif sql.startswith("update ideas set"):
                columns = [part.split(" = ")[0] for part in sql.split(" where ")[0].removeprefix("update ideas set ").split(", ")]
                idea_id = params[-1]
                idea = ideas[idea_id]
                for column, value in zip(columns, params[:-1]):
                    idea[column] = json.loads(value) if column == "tags" else value
                self.rowcount = 1
                self._rows = []
            elif sql.startswith("delete from ideas"):
                idea_id, user_id = params
                idea = ideas.get(idea_id)
                if idea and idea["user_id"] == user_id and idea["status"] == "Pending":
                    del ideas[idea_id]
                    self.rowcount = 1
                else:
                    self.rowcount = 0
                self._rows = []
            else:
                raise AssertionError(f"Unexpected SQL in test: {query}")

        def fetchone(self):
            return self._rows[0] if self._rows else None

        def fetchall(self):
            return list(self._rows)

        def close(self):
            pass

    class FakeConnection:
        in_transaction = False

        def cursor(self, dictionary=False):
            return FakeCursor()

        def start_transaction(self):
            self.in_transaction = True

        def commit(self):
            self.in_transaction = False

        def rollback(self):
            self.in_transaction = False

    fake_connection = FakeConnection()
    monkeypatch.setattr(ideas_module, "get_db", lambda: fake_connection)
    app = create_app()
    app.config.update(TESTING=True, UPLOAD_FOLDER=str(tmp_path))

    with app.test_client() as client:
        yield client, ideas


def authenticate(client, user_id=1, role="student"):
    with client.session_transaction() as session:
        session["user_id"] = user_id
        session["role"] = role


def submit_payload(**overrides):
    payload = {
        "title": "Campus garden",
        "description": "Create a shared garden for students on campus.",
        "category": "Campus Life",
        "tags": ["green", "community"],
    }
    payload.update(overrides)
    return payload


def test_ideas_require_student_authentication(idea_client):
    client, _ = idea_client

    assert client.get("/api/ideas").status_code == 401
    assert client.post("/api/ideas", json=submit_payload()).status_code == 401

    authenticate(client, role="admin")
    response = client.get("/api/ideas")
    assert response.status_code == 403


def test_students_can_submit_browse_and_get_idea_details(idea_client):
    client, _ = idea_client
    authenticate(client)

    response = client.post("/api/ideas", json=submit_payload(student_id=2))

    assert response.status_code == 400
    assert "student_id" in response.json["message"]

    response = client.post("/api/ideas", json=submit_payload())
    assert response.status_code == 201
    idea = response.json["data"]["idea"]
    assert idea["student"] == {"user_id": 1, "full_name": "Student One"}
    assert idea["tags"] == ["green", "community"]
    assert idea["status"] == "Pending"
    assert idea["attachment_path"] is None

    feed = client.get("/api/ideas")
    mine = client.get("/api/ideas/mine")
    details = client.get(f"/api/ideas/{idea['idea_id']}")
    assert len(feed.json["data"]) == 1
    assert len(mine.json["data"]) == 1
    assert details.json["data"]["idea"]["idea_id"] == idea["idea_id"]


def test_students_can_submit_multiple_ideas(idea_client):
    client, _ = idea_client
    authenticate(client)

    first = client.post("/api/ideas", json=submit_payload())
    second = client.post("/api/ideas", json=submit_payload(title="Campus shuttle tracker"))

    assert first.status_code == 201
    assert second.status_code == 201
    assert len(client.get("/api/student/ideas").json["data"]) == 2


def test_students_can_edit_only_their_own_pending_ideas(idea_client):
    client, ideas = idea_client
    authenticate(client)
    created = client.post("/api/ideas", json=submit_payload()).json["data"]["idea"]
    idea_id = created["idea_id"]

    response = client.patch(f"/api/ideas/{idea_id}", json={"title": "Updated garden idea"})
    assert response.status_code == 200
    assert response.json["data"]["idea"]["title"] == "Updated garden idea"

    ideas[idea_id]["user_id"] = 2
    response = client.patch(f"/api/ideas/{idea_id}", json={"title": "Trying to take over"})
    assert response.status_code == 404


@pytest.mark.parametrize("status", ["Accepted", "Rejected"])
def test_reviewed_ideas_cannot_be_edited_or_deleted(idea_client, status):
    client, ideas = idea_client
    authenticate(client)
    created = client.post("/api/ideas", json=submit_payload()).json["data"]["idea"]
    ideas[created["idea_id"]]["status"] = status

    edit = client.patch(f"/api/ideas/{created['idea_id']}", json={"title": "Changed"})
    delete = client.delete(f"/api/ideas/{created['idea_id']}")

    assert edit.status_code == 409
    assert delete.status_code == 409


def test_students_can_delete_their_own_pending_idea(idea_client):
    client, ideas = idea_client
    authenticate(client)
    created = client.post("/api/ideas", json=submit_payload()).json["data"]["idea"]

    response = client.delete(f"/api/ideas/{created['idea_id']}")

    assert response.status_code == 200
    assert created["idea_id"] not in ideas


def test_uploads_are_saved_under_generated_names(idea_client):
    client, _ = idea_client
    authenticate(client)

    response = client.post(
        "/api/ideas",
        data={
            "title": "Campus garden",
            "description": "Create a shared garden for students on campus.",
            "category": "Campus Life",
            "tags": "green, community",
            "attachment": (io.BytesIO(b"sample"), "../unsafe.txt"),
        },
        content_type="multipart/form-data",
    )
    assert response.status_code == 400

    response = client.post(
        "/api/ideas",
        data={
            "title": "Campus garden",
            "description": "Create a shared garden for students on campus.",
            "category": "Campus Life",
            "tags": "green, community",
            "attachment": (io.BytesIO(b"sample"), "photo.png"),
        },
        content_type="multipart/form-data",
    )

    assert response.status_code == 201
    path = response.json["data"]["idea"]["attachment_path"]
    assert path.startswith("uploads/")
    assert Path(client.application.config["UPLOAD_FOLDER"], Path(path).name).exists()
