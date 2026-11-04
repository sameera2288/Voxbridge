import json
import sys
from pathlib import Path

import mysql.connector
import pytest
from flask import session

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import routes.admin as admin_module
import routes.auth as auth_module
from app import create_app


@pytest.fixture
def admin_client(monkeypatch):
    users = {
        1: {
            "user_id": 1,
            "full_name": "Campus Admin",
            "email": "admin@example.com",
            "role": "admin",
            "registered_at": "2026-01-01T00:00:00",
            "password_hash": "never return this",
        },
        2: {
            "user_id": 2,
            "full_name": "Student One",
            "email": "student@example.com",
            "role": "student",
            "registered_at": "2026-02-01T00:00:00",
            "password_hash": "never return this either",
        },
    }
    ideas = {
        10: {
            "idea_id": 10,
            "user_id": 2,
            "title": "Solar study benches",
            "description": "Install solar benches around the library.",
            "category": "Sustainability",
            "tags": ["solar", "campus"],
            "attachment_path": None,
            "status": "Pending",
            "created_at": "2026-03-01T00:00:00",
            "updated_at": "2026-03-01T00:00:00",
            "like_count": 4,
            "comment_count": 2,
        },
        11: {
            "idea_id": 11,
            "user_id": 2,
            "title": "Campus shuttle app",
            "description": "Show live campus shuttle locations.",
            "category": "Technology",
            "tags": ["transport"],
            "attachment_path": None,
            "status": "Accepted",
            "created_at": "2026-02-01T00:00:00",
            "updated_at": "2026-02-02T00:00:00",
            "like_count": 9,
            "comment_count": 1,
        },
    }
    notifications = []

    def idea_row(idea):
        student = users[idea["user_id"]]
        return {
            **idea,
            "tags": json.dumps(idea["tags"]),
            "student_name": student["full_name"],
            "student_email": student["email"],
        }

    class FakeCursor:
        def __init__(self):
            self._rows = []
            self.rowcount = 0

        def execute(self, query, params=()):
            sql = " ".join(query.lower().split())
            params = tuple(params or ())

            if sql.startswith("select role from users"):
                user = users.get(params[0])
                self._rows = [{"role": user["role"]}] if user else []
            elif "as total_students" in sql:
                self._rows = [
                    {
                        "total_students": sum(u["role"] == "student" for u in users.values()),
                        "total_ideas": len(ideas),
                        "pending_ideas": sum(i["status"] == "Pending" for i in ideas.values()),
                        "accepted_ideas": sum(i["status"] == "Accepted" for i in ideas.values()),
                        "rejected_ideas": sum(i["status"] == "Rejected" for i in ideas.values()),
                        "total_likes": sum(i["like_count"] for i in ideas.values()),
                        "total_comments": sum(i["comment_count"] for i in ideas.values()),
                    }
                ]
            elif sql.startswith("select count(*) as total"):
                selected = list(ideas.values())
                p = iter(params)
                if "i.status = %s" in sql:
                    status = next(p)
                    selected = [idea for idea in selected if idea["status"] == status]
                if "i.category = %s" in sql:
                    category = next(p)
                    selected = [idea for idea in selected if idea["category"] == category]
                if "i.title like %s" in sql:
                    needle = next(p).strip("%").lower()
                    next(p)
                    next(p)
                    selected = [
                        idea
                        for idea in selected
                        if needle
                        in " ".join(
                            [idea["title"], idea["description"], " ".join(idea["tags"])]
                        ).lower()
                    ]
                self._rows = [{"total": len(selected)}]
            elif sql.startswith("select i.idea_id"):
                selected = list(ideas.values())
                if " limit %s offset %s" in sql:
                    p = iter(params[1:-2])
                    if "i.status = %s" in sql:
                        status = next(p)
                        selected = [idea for idea in selected if idea["status"] == status]
                    if "i.category = %s" in sql:
                        category = next(p)
                        selected = [idea for idea in selected if idea["category"] == category]
                    if "i.title like %s" in sql:
                        needle = next(p).strip("%").lower()
                        next(p)
                        next(p)
                        selected = [
                            idea
                            for idea in selected
                            if needle
                            in " ".join(
                                [idea["title"], idea["description"], " ".join(idea["tags"])]
                            ).lower()
                        ]
                    if "order by like_count desc" in sql:
                        selected.sort(key=lambda i: (i["like_count"], i["created_at"]), reverse=True)
                    elif "order by comment_count desc" in sql:
                        selected.sort(key=lambda i: (i["comment_count"], i["created_at"]), reverse=True)
                    elif "order by i.created_at asc" in sql:
                        selected.sort(key=lambda i: (i["created_at"], -i["idea_id"]))
                    else:
                        selected.sort(key=lambda i: (i["created_at"], i["idea_id"]), reverse=True)
                    selected = selected[params[-1]:params[-1] + params[-2]]
                elif "where i.idea_id = %s" in sql:
                    selected = [idea for idea in selected if idea["idea_id"] == params[0]]
                else:
                    selected.sort(key=lambda i: (i["created_at"], i["idea_id"]), reverse=True)
                self._rows = [idea_row(idea) for idea in selected]
            elif sql.startswith("update ideas set status"):
                status, idea_id = params
                idea = ideas.get(idea_id)
                if idea and idea["status"] == "Pending":
                    idea["status"] = status
                    idea["updated_at"] = "2026-11-05T00:00:00"
                    self.rowcount = 1
                else:
                    self.rowcount = 0
                self._rows = []
            elif sql.startswith("insert into notifications"):
                user_id, idea_id, notification_message = params
                notifications.append(
                    {
                        "notification_id": len(notifications) + 1,
                        "user_id": user_id,
                        "idea_id": idea_id,
                        "notification_message": notification_message,
                        "is_read": False,
                        "created_at": "2026-11-05T00:00:00",
                    }
                )
                self.rowcount = 1
                self._rows = []
            elif "from users" in sql and "role = 'student'" in sql:
                selected = [u for u in users.values() if u["role"] == "student"]
                if "where user_id = %s" in sql:
                    selected = [u for u in selected if u["user_id"] == params[0]]
                self._rows = [
                    {
                        "user_id": user["user_id"],
                        "full_name": user["full_name"],
                        "email": user["email"],
                        "registered_at": user["registered_at"],
                    }
                    for user in selected
                ]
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

    fake_db = FakeConnection()
    monkeypatch.setattr(admin_module, "get_db", lambda: fake_db)
    monkeypatch.setattr(auth_module, "get_db", lambda: fake_db)
    app = create_app()
    app.config["TESTING"] = True
    app.extensions["test_ideas"] = ideas
    app.extensions["test_notifications"] = notifications

    with app.test_client() as client:
        yield client, users, ideas


def authenticate(client, user_id=1, role="student"):
    with client.session_transaction() as current_session:
        current_session["user_id"] = user_id
        current_session["role"] = role


def test_admin_routes_require_database_admin_role(admin_client):
    client, _, _ = admin_client

    assert client.get("/api/admin/dashboard").status_code == 401

    authenticate(client, user_id=2, role="admin")
    response = client.get("/api/admin/dashboard")
    assert response.status_code == 403

    authenticate(client, user_id=1, role="student")
    assert client.get("/api/admin/dashboard").status_code == 200


def test_admin_authorization_reports_database_errors_cleanly(admin_client, monkeypatch):
    client, _, _ = admin_client
    authenticate(client, user_id=1, role="admin")

    class BrokenConnection:
        def cursor(self, dictionary=False):
            raise mysql.connector.Error("database unavailable")

    monkeypatch.setattr(auth_module, "get_db", lambda: BrokenConnection())
    response = client.get("/api/admin/dashboard")

    assert response.status_code == 500
    assert response.json["error_code"] == "database_error"
    assert "database unavailable" not in response.json["message"]


def test_dashboard_returns_all_required_statistics(admin_client):
    client, _, _ = admin_client
    authenticate(client)

    response = client.get("/api/admin/dashboard")

    assert response.status_code == 200
    assert response.json["data"]["stats"] == {
        "total_students": 1,
        "total_ideas": 2,
        "pending_ideas": 1,
        "accepted_ideas": 1,
        "rejected_ideas": 0,
        "total_likes": 13,
        "total_comments": 3,
    }


def test_admin_can_search_filter_sort_and_view_ideas(admin_client):
    client, _, _ = admin_client
    authenticate(client)

    response = client.get(
        "/api/admin/ideas?status=Pending&category=Sustainability&q=solar&sort=popular"
    )
    assert response.status_code == 200
    assert len(response.json["data"]) == 1
    idea = response.json["data"][0]
    assert idea["student"] == {
        "user_id": 2,
        "full_name": "Student One",
        "email": "student@example.com",
    }
    assert idea["like_count"] == 4
    assert idea["comment_count"] == 2
    assert response.json["meta"]["pagination"]["total"] == 1

    detail = client.get("/api/admin/ideas/10")
    assert detail.status_code == 200
    assert detail.json["data"]["idea"]["description"] == "Install solar benches around the library."

    invalid = client.get("/api/admin/ideas?status=unknown")
    assert invalid.status_code == 400


@pytest.mark.parametrize("status", ["Accepted", "Rejected"])
def test_admin_can_review_pending_ideas_and_record_status(status, admin_client):
    client, _, ideas = admin_client
    authenticate(client)

    response = client.patch("/api/admin/ideas/10/status", json={"status": status})

    assert response.status_code == 200
    assert response.json["data"]["idea"]["status"] == status
    assert ideas[10]["user_id"] == 2
    assert ideas[10]["updated_at"] == "2026-11-05T00:00:00"
    notification = client.application.extensions["test_notifications"][0]
    assert notification["user_id"] == 2
    assert notification["idea_id"] == 10
    assert notification["notification_message"] == f'Your idea "{ideas[10]["title"]}" was {status.lower()}.'
    assert notification["is_read"] is False

    repeated = client.patch("/api/admin/ideas/10/status", json={"status": "Accepted"})
    assert repeated.status_code == 409
    assert len(client.application.extensions["test_notifications"]) == 1


def test_admin_review_validates_status_and_missing_ideas(admin_client):
    client, _, _ = admin_client
    authenticate(client)

    assert client.patch("/api/admin/ideas/10/status", json={}).status_code == 400
    assert client.patch("/api/admin/ideas/10/status", json={"status": "Pending"}).status_code == 400
    assert client.patch("/api/admin/ideas/999/status", json={"status": "Accepted"}).status_code == 404


def test_admin_can_view_student_details_without_password_hashes(admin_client):
    client, _, _ = admin_client
    authenticate(client)

    listing = client.get("/api/admin/students")
    detail = client.get("/api/admin/students/2")

    assert listing.status_code == 200
    assert detail.status_code == 200
    assert listing.json["data"][0]["email"] == "student@example.com"
    assert "password_hash" not in listing.json["data"][0]
    assert "password_hash" not in detail.json["data"]["student"]
    assert client.get("/api/admin/students/1").status_code == 404


def test_admin_idea_listing_supports_shared_sorting_and_pagination(admin_client):
    client, _, _ = admin_client
    authenticate(client)

    default_page = client.get("/api/admin/ideas?per_page=1&page=1")
    assert default_page.status_code == 200
    assert default_page.json["data"][0]["idea_id"] == 11
    assert default_page.json["meta"]["pagination"] == {
        "page": 1,
        "per_page": 1,
        "total": 2,
        "total_pages": 2,
    }

    second_page = client.get("/api/admin/ideas?per_page=1&page=2&sort=oldest")
    assert second_page.json["data"][0]["idea_id"] == 10

    most_commented = client.get("/api/admin/ideas?sort=most_commented")
    assert most_commented.json["data"][0]["idea_id"] == 10
    assert client.get("/api/admin/ideas?sort=unknown").status_code == 400
    assert client.get("/api/admin/ideas?per_page=1000").status_code == 400
