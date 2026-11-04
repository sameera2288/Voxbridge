import io
import json
import sys
from pathlib import Path

import pytest
from flask import session

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import routes.ideas as ideas_module
import routes.student as student_module
from app import create_app


@pytest.fixture
def idea_client(monkeypatch, tmp_path):
    users = {
        1: {"user_id": 1, "full_name": "Student One"},
        2: {"user_id": 2, "full_name": "Student Two"},
    }
    ideas = {}
    likes = set()
    comments = {}
    notifications = [
        {
            "notification_id": 1,
            "user_id": 1,
            "idea_id": 1,
            "notification_message": "Your idea was accepted.",
            "is_read": False,
            "created_at": "2026-11-05T00:00:00",
        },
        {
            "notification_id": 2,
            "user_id": 2,
            "idea_id": 2,
            "notification_message": "A different student's update.",
            "is_read": False,
            "created_at": "2026-11-05T00:00:00",
        },
        {
            "notification_id": 3,
            "user_id": 1,
            "idea_id": 3,
            "notification_message": "An older notification.",
            "is_read": True,
            "created_at": "2026-11-04T00:00:00",
        },
    ]
    next_id = 1
    next_comment_id = 1

    def row_for(idea):
        return {
            **idea,
            "tags": json.dumps(idea["tags"]),
            "student_name": users[idea["user_id"]]["full_name"],
            "like_count": sum(1 for _, idea_id in likes if idea_id == idea["idea_id"]),
            "comment_count": sum(1 for item in comments.values() if item["idea_id"] == idea["idea_id"]),
            "liked_by_current_user": (session.get("user_id"), idea["idea_id"]) in likes,
        }

    def comment_row(comment):
        return {
            **comment,
            "author_name": users[comment["user_id"]]["full_name"],
        }

    class FakeCursor:
        def __init__(self):
            self.lastrowid = None
            self.rowcount = 0
            self._rows = []

        def execute(self, query, params=()):
            nonlocal next_id, next_comment_id
            sql = " ".join(query.lower().split())
            params = tuple(params or ())

            if sql.startswith("select count(*) as total"):
                selected = list(ideas.values())
                p = iter(params)
                if "i.user_id = %s" in sql:
                    owner_id = next(p)
                    selected = [idea for idea in selected if idea["user_id"] == owner_id]
                if "i.status = %s" in sql:
                    status = next(p)
                    selected = [idea for idea in selected if idea["status"] == status]
                if "i.category = %s" in sql:
                    category = next(p)
                    selected = [idea for idea in selected if idea["category"] == category]
                if "json_contains(i.tags, json_quote(%s))" in sql:
                    tag = next(p)
                    selected = [idea for idea in selected if tag in idea["tags"]]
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
                return
            elif sql.startswith("select idea_id from ideas where idea_id = %s"):
                self._rows = [{"idea_id": params[0]}] if params[0] in ideas else []
                return
            elif sql.startswith("select comment_id, idea_id, user_id from comments"):
                comment = comments.get(params[0])
                self._rows = [comment_row(comment)] if comment else []
                return
            elif sql.startswith("select comment_id, user_id from comments"):
                comment = comments.get(params[0])
                self._rows = [comment_row(comment)] if comment else []
                return
            elif "from comments as c" in sql and "where c.idea_id = %s" in sql:
                self._rows = [
                    comment_row(comment)
                    for comment in sorted(comments.values(), key=lambda item: item["comment_id"])
                    if comment["idea_id"] == params[0]
                ]
                return
            elif "from comments as c" in sql and "where c.comment_id = %s" in sql:
                comment = comments.get(params[0])
                self._rows = [comment_row(comment)] if comment else []
                return
            elif sql.startswith("select count(*) as like_count from likes"):
                self._rows = [{"like_count": sum(1 for _, idea_id in likes if idea_id == params[0])}]
                return
            elif sql.startswith("insert ignore into likes"):
                likes.add((params[0], params[1]))
                self.rowcount = 1
                self._rows = []
                return
            elif sql.startswith("select notification_id, idea_id, notification_message"):
                self._rows = [
                    item.copy()
                    for item in notifications
                    if item["user_id"] == params[0]
                ]
                self._rows.sort(key=lambda item: (item["created_at"], item["notification_id"]), reverse=True)
                return
            elif sql.startswith("update notifications set is_read"):
                is_read, notification_id, user_id = params
                matches = [
                    item
                    for item in notifications
                    if item["notification_id"] == notification_id and item["user_id"] == user_id
                ]
                for item in matches:
                    item["is_read"] = bool(is_read)
                self.rowcount = int(bool(matches))
                self._rows = []
                return
            elif sql.startswith("select notification_id from notifications"):
                matches = [
                    item
                    for item in notifications
                    if item["notification_id"] == params[0] and item["user_id"] == params[1]
                ]
                self._rows = [{"notification_id": item["notification_id"]} for item in matches]
                return
            elif sql.startswith("delete from likes"):
                likes.discard((params[0], params[1]))
                self.rowcount = 1
                self._rows = []
                return
            elif sql.startswith("insert into comments"):
                user_id, idea_id, comment_text = params
                comment_id = next_comment_id
                next_comment_id += 1
                self.lastrowid = comment_id
                comments[comment_id] = {
                    "comment_id": comment_id,
                    "idea_id": idea_id,
                    "user_id": user_id,
                    "comment_text": comment_text,
                    "created_at": "2026-11-05T00:00:00",
                    "updated_at": "2026-11-05T00:00:00",
                }
                self._rows = []
                return
            elif sql.startswith("update comments set"):
                comment_text, comment_id = params
                comments[comment_id]["comment_text"] = comment_text
                self.rowcount = 1
                self._rows = []
                return
            elif sql.startswith("delete from comments"):
                comments.pop(params[0], None)
                self.rowcount = 1
                self._rows = []
                return
            if (
                sql.startswith("select i.idea_id")
                and " as liked_by_current_user" in sql
                and " limit %s offset %s" in sql
            ):
                selected = list(ideas.values())
                p = iter(params[1:])
                if "i.user_id = %s" in sql:
                    owner_id = next(p)
                    selected = [idea for idea in selected if idea["user_id"] == owner_id]
                if "i.status = %s" in sql:
                    status = next(p)
                    selected = [idea for idea in selected if idea["status"] == status]
                if "i.category = %s" in sql:
                    category = next(p)
                    selected = [idea for idea in selected if idea["category"] == category]
                if "json_contains(i.tags, json_quote(%s))" in sql:
                    tag = next(p)
                    selected = [idea for idea in selected if tag in idea["tags"]]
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
                    selected.sort(key=lambda i: (len([x for x in likes if x[1] == i["idea_id"]]), i["created_at"], i["idea_id"]), reverse=True)
                elif "order by comment_count desc" in sql:
                    selected.sort(key=lambda i: (sum(c["idea_id"] == i["idea_id"] for c in comments.values()), i["created_at"], i["idea_id"]), reverse=True)
                elif "order by i.created_at asc" in sql:
                    selected.sort(key=lambda i: (i["created_at"], -i["idea_id"]))
                else:
                    selected.sort(key=lambda i: (i["created_at"], i["idea_id"]), reverse=True)
                limit = params[-2]
                offset = params[-1]
                selected = selected[offset:offset + limit]
                self._rows = [row_for(idea) for idea in selected]
            elif sql.startswith("select") and "where i.idea_id = %s" in sql:
                idea = ideas.get(params[1])
                self._rows = [row_for(idea)] if idea else []
            elif sql.startswith("select") and "where i.user_id = %s" in sql:
                self._rows = [
                    row_for(idea)
                    for idea in sorted(ideas.values(), key=lambda item: item["idea_id"], reverse=True)
                    if idea["user_id"] == params[1]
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
                if not any(
                    sql.startswith(prefix)
                    for prefix in (
                        "select idea_id from ideas",
                        "select comment_id, idea_id, user_id from comments",
                        "select comment_id, user_id from comments",
                        "select count(*) as like_count from likes",
                        "insert ignore into likes",
                        "delete from likes",
                        "insert into comments",
                        "update comments set",
                        "delete from comments",
                        "select notification_id, idea_id, notification_message",
                        "update notifications set is_read",
                        "select notification_id from notifications",
                    )
                ):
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
    monkeypatch.setattr(student_module, "get_db", lambda: fake_connection)
    app = create_app()
    app.config.update(TESTING=True, UPLOAD_FOLDER=str(tmp_path))
    app.extensions["test_ideas"] = ideas
    app.extensions["test_likes"] = likes
    app.extensions["test_comments"] = comments
    app.extensions["test_notifications"] = notifications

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
    assert feed.json["meta"]["pagination"]["total"] == 1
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


def test_like_and_unlike_are_idempotent_and_counts_are_returned(idea_client):
    client, _ = idea_client
    authenticate(client)
    idea = client.post("/api/ideas", json=submit_payload()).json["data"]["idea"]
    url = f"/api/ideas/{idea['idea_id']}/like"

    first_like = client.post(url)
    duplicate_like = client.post(url)
    assert first_like.status_code == 200
    assert duplicate_like.status_code == 200
    assert first_like.json["data"]["like_count"] == 1
    assert duplicate_like.json["data"]["like_count"] == 1
    assert duplicate_like.json["data"]["liked_by_current_user"] is True

    details = client.get(f"/api/ideas/{idea['idea_id']}")
    assert details.json["data"]["idea"]["like_count"] == 1
    assert details.json["data"]["idea"]["liked_by_current_user"] is True

    first_unlike = client.delete(url)
    duplicate_unlike = client.delete(url)
    assert first_unlike.status_code == 200
    assert duplicate_unlike.status_code == 200
    assert duplicate_unlike.json["data"]["like_count"] == 0
    assert duplicate_unlike.json["data"]["liked_by_current_user"] is False


def test_likes_require_auth_and_reject_missing_ideas(idea_client):
    client, _ = idea_client

    assert client.post("/api/ideas/55/like").status_code == 401
    authenticate(client)
    response = client.post("/api/ideas/55/like")
    assert response.status_code == 404
    assert client.delete("/api/ideas/55/like").status_code == 404


def test_comments_can_be_created_listed_edited_and_deleted_by_author(idea_client):
    client, _ = idea_client
    authenticate(client)
    idea = client.post("/api/ideas", json=submit_payload()).json["data"]["idea"]

    created = client.post(
        f"/api/ideas/{idea['idea_id']}/comments",
        json={"comment_text": "This could help our campus."},
    )
    assert created.status_code == 201
    comment = created.json["data"]["comment"]
    assert comment["author"] == {"user_id": 1, "full_name": "Student One"}
    assert comment["comment_text"] == "This could help our campus."

    listing = client.get(f"/api/ideas/{idea['idea_id']}/comments")
    assert listing.status_code == 200
    assert listing.json["data"]["comment_count"] == 1
    assert listing.json["data"]["comments"][0]["comment_id"] == comment["comment_id"]

    updated = client.patch(
        f"/api/comments/{comment['comment_id']}",
        json={"comment_text": "Updated comment text."},
    )
    assert updated.status_code == 200
    assert updated.json["data"]["comment"]["comment_text"] == "Updated comment text."
    assert client.get(f"/api/ideas/{idea['idea_id']}").json["data"]["idea"]["comment_count"] == 1

    deleted = client.delete(f"/api/comments/{comment['comment_id']}")
    assert deleted.status_code == 200
    assert client.get(f"/api/ideas/{idea['idea_id']}/comments").json["data"]["comment_count"] == 0


def test_students_cannot_edit_or_delete_another_students_comment(idea_client):
    client, _ = idea_client
    authenticate(client)
    idea = client.post("/api/ideas", json=submit_payload()).json["data"]["idea"]
    comment = client.post(
        f"/api/ideas/{idea['idea_id']}/comments",
        json={"comment_text": "Original comment."},
    ).json["data"]["comment"]

    authenticate(client, user_id=2)
    edit = client.patch(
        f"/api/comments/{comment['comment_id']}",
        json={"comment_text": "Unauthorized edit."},
    )
    delete = client.delete(f"/api/comments/{comment['comment_id']}")

    assert edit.status_code == 404
    assert delete.status_code == 404


@pytest.mark.parametrize(
    ("payload", "expected_status"),
    [
        ({}, 400),
        ({"comment_text": "   "}, 400),
        ({"comment_text": "x" * 2001}, 400),
    ],
)
def test_comments_validate_content(payload, expected_status, idea_client):
    client, _ = idea_client
    authenticate(client)
    idea = client.post("/api/ideas", json=submit_payload()).json["data"]["idea"]

    response = client.post(f"/api/ideas/{idea['idea_id']}/comments", json=payload)

    assert response.status_code == expected_status
    assert response.json["status"] == "error"


def test_all_comment_operations_require_authentication(idea_client):
    client, _ = idea_client
    assert client.get("/api/ideas/1/comments").status_code == 401
    assert client.post("/api/ideas/1/comments", json={"comment_text": "Hello."}).status_code == 401
    assert client.patch("/api/comments/1", json={"comment_text": "Edited."}).status_code == 401
    assert client.delete("/api/comments/1").status_code == 401


def test_student_search_combines_partial_terms_and_filters(idea_client):
    client, ideas = idea_client
    authenticate(client)
    first = client.post("/api/ideas", json=submit_payload()).json["data"]["idea"]
    second = client.post(
        "/api/ideas",
        json=submit_payload(
            title="Solar art installation",
            description="A creative campus sculpture.",
            category="Sustainability",
            tags=["sunlight"],
        ),
    ).json["data"]["idea"]
    ideas[first["idea_id"]]["category"] = "Sustainability"
    ideas[second["idea_id"]]["status"] = "Accepted"

    response = client.get(
        "/api/ideas?q=reen&category=Sustainability&tag=green&status=Pending&sort=newest&page=1&per_page=5"
    )

    assert response.status_code == 200
    assert [item["idea_id"] for item in response.json["data"]] == [first["idea_id"]]
    assert response.json["meta"]["pagination"] == {
        "page": 1,
        "per_page": 5,
        "total": 1,
        "total_pages": 1,
    }


def test_student_sorting_uses_actual_like_and_comment_counts(idea_client):
    client, _ = idea_client
    authenticate(client)
    created = [
        client.post("/api/ideas", json=submit_payload(title=f"Campus idea {index}")).json["data"]["idea"]
        for index in range(3)
    ]
    likes = client.application.extensions["test_likes"]
    comments = client.application.extensions["test_comments"]
    ideas = client.application.extensions["test_ideas"]
    likes.update({(2, created[0]["idea_id"]), (3, created[0]["idea_id"]), (2, created[1]["idea_id"])})
    comments[1] = {"idea_id": created[2]["idea_id"]}
    comments[2] = {"idea_id": created[2]["idea_id"]}
    comments[3] = {"idea_id": created[1]["idea_id"]}

    popular = client.get("/api/ideas?sort=most_liked")
    commented = client.get("/api/ideas?sort=most_commented")

    assert [item["idea_id"] for item in popular.json["data"]] == [
        created[0]["idea_id"],
        created[1]["idea_id"],
        created[2]["idea_id"],
    ]
    assert [item["idea_id"] for item in commented.json["data"]] == [
        created[2]["idea_id"],
        created[1]["idea_id"],
        created[0]["idea_id"],
    ]


def test_student_pagination_and_listing_parameter_validation(idea_client):
    client, _ = idea_client
    authenticate(client)
    for index in range(3):
        client.post("/api/ideas", json=submit_payload(title=f"Campus idea {index}"))

    page = client.get("/api/ideas?page=2&per_page=2")
    assert page.status_code == 200
    assert len(page.json["data"]) == 1
    assert page.json["meta"]["pagination"]["total"] == 3
    assert page.json["meta"]["pagination"]["total_pages"] == 2
    assert client.get("/api/ideas?sort=bad").status_code == 400
    assert client.get("/api/ideas?page=zero").status_code == 400
    assert client.get("/api/ideas?per_page=101").status_code == 400
    assert client.get(f"/api/ideas?tag={'x' * 31}").status_code == 400


def test_student_can_retrieve_notifications_and_unread_count(idea_client):
    client, _ = idea_client
    authenticate(client)

    response = client.get("/api/student/notifications")

    assert response.status_code == 200
    assert response.json["data"]["unread_count"] == 1
    items = response.json["data"]["notifications"]
    assert len(items) == 2
    assert items[0]["message"] == "Your idea was accepted."
    assert items[0]["created_at"] == "2026-11-05T00:00:00"
    assert all(item["notification_id"] != 2 for item in items)


def test_student_can_mark_notifications_read_and_unread(idea_client):
    client, _ = idea_client
    authenticate(client)

    marked_read = client.patch("/api/student/notifications/1", json={"is_read": True})
    assert marked_read.status_code == 200
    assert marked_read.json["data"]["is_read"] is True
    assert client.get("/api/student/notifications").json["data"]["unread_count"] == 0

    marked_unread = client.patch("/api/student/notifications/1", json={"is_read": False})
    assert marked_unread.status_code == 200
    assert marked_unread.json["data"]["is_read"] is False
    assert client.get("/api/student/notifications").json["data"]["unread_count"] == 1


def test_student_cannot_access_another_students_notifications(idea_client):
    client, _ = idea_client
    authenticate(client)

    response = client.patch("/api/student/notifications/2", json={"is_read": True})

    assert response.status_code == 404
    assert all(
        item["notification_id"] != 2
        for item in client.get("/api/student/notifications").json["data"]["notifications"]
    )


def test_notification_read_status_requires_boolean_and_student_auth(idea_client):
    client, _ = idea_client

    assert client.get("/api/student/notifications").status_code == 401
    assert client.patch("/api/student/notifications/1", json={"is_read": "true"}).status_code == 401

    authenticate(client)
    invalid = client.patch("/api/student/notifications/1", json={"is_read": "true"})
    assert invalid.status_code == 400

    authenticate(client, role="admin")
    assert client.get("/api/student/notifications").status_code == 403
