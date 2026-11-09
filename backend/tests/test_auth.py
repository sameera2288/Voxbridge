import sys
from pathlib import Path

import pytest
import mysql.connector

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import routes.auth as auth_module
import app as app_module
from database import DatabaseConfigurationError
from app import create_app


@pytest.fixture
def client(monkeypatch):
    users = {}
    next_id = 1

    class FakeCursor:
        def __init__(self):
            self.lastrowid = None
            self._rows = []

        def execute(self, query, params=()):
            nonlocal next_id
            q = (query or "").lower()
            params = tuple(params or ())

            if "from users where email" in q:
                email = params[0]
                row = users.get(email)
                self._rows = [row] if row else []
                return self

            if "from users where user_id" in q:
                user_id = params[0]
                self._rows = [row for row in users.values() if row["user_id"] == user_id]
                return self

            if "insert into users" in q:
                full_name, email, password_hash_value, role = params
                if email in users:
                    raise ValueError("Duplicate email")
                user = {
                    "user_id": next_id,
                    "full_name": full_name,
                    "email": email,
                    "password_hash": password_hash_value,
                    "role": role,
                    "registered_at": "2026-01-01T00:00:00",
                }
                users[email] = user
                next_id += 1
                self.lastrowid = user["user_id"]
                self._rows = []
                return self

            self._rows = []
            return self

        def fetchone(self):
            return self._rows[0] if self._rows else None

        def close(self):
            pass

    class FakeDB:
        def cursor(self, dictionary=False):
            return FakeCursor()

    fake_db = FakeDB()
    monkeypatch.setattr(auth_module, "get_db", lambda: fake_db)

    app = create_app()
    app.config["TESTING"] = True

    with app.test_client() as test_client:
        yield test_client


def test_register_success(client):
    payload = {
        "full_name": "Alice Student",
        "email": "alice@example.com",
        "password": "StrongPass123",
        "confirm_password": "StrongPass123",
    }

    response = client.post("/api/auth/register", json=payload)

    assert response.status_code == 201
    assert response.json["status"] == "success"
    assert response.json["data"]["user"]["email"] == "alice@example.com"
    assert response.json["data"]["user"]["role"] == "student"
    assert "password_hash" not in response.json["data"]["user"]


def test_register_rejects_admin_role(client):
    payload = {
        "full_name": "Admin Attempt",
        "email": "adminattempt@example.com",
        "password": "StrongPass123",
        "confirm_password": "StrongPass123",
        "role": "admin",
    }

    response = client.post("/api/auth/register", json=payload)

    assert response.status_code == 400
    assert response.json["error_code"] == "validation_error"
    assert "Admin role" in response.json["message"]


def test_duplicate_email_registration_fails(client):
    payload = {
        "full_name": "Alice Student",
        "email": "duplicate@example.com",
        "password": "StrongPass123",
        "confirm_password": "StrongPass123",
    }

    first = client.post("/api/auth/register", json=payload)
    second = client.post("/api/auth/register", json=payload)

    assert first.status_code == 201
    assert second.status_code == 409
    assert second.json["error_code"] == "conflict"


def test_login_success_and_logout(client):
    email = "login@example.com"
    password = "StrongPass123"

    client.post(
        "/api/auth/register",
        json={
            "full_name": "Login User",
            "email": email,
            "password": password,
            "confirm_password": password,
        },
    )

    login_response = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )

    assert login_response.status_code == 200
    assert login_response.json["status"] == "success"
    assert login_response.json["data"]["user"]["email"] == email

    with client.session_transaction() as session:
        assert session.get("user_id") is not None
        assert session.permanent

    logout_response = client.post("/api/auth/logout")
    assert logout_response.status_code == 200
    assert logout_response.json["message"] == "Logged out successfully."

    with client.session_transaction() as session:
        assert "user_id" not in session


def test_unauthorized_access_requires_login(client):
    response = client.get("/api/auth/me")
    assert response.status_code == 401
    assert response.json["error_code"] == "unauthorized"
    assert response.json["message"] == "Authentication required."


def test_auth_database_errors_are_reported_clearly(client, monkeypatch):
    def fail_database():
        raise mysql.connector.Error("database unavailable")

    monkeypatch.setattr(auth_module, "get_db", fail_database)
    payload = {
        "full_name": "Alice Student",
        "email": "alice@example.com",
        "password": "StrongPass123",
        "confirm_password": "StrongPass123",
    }

    register_response = client.post("/api/auth/register", json=payload)
    login_response = client.post(
        "/api/auth/login",
        json={"email": payload["email"], "password": payload["password"]},
    )

    for response in (register_response, login_response):
        assert response.status_code == 500
        assert response.json["error_code"] == "database_error"
        assert "backend/.env" in response.json["message"]


def test_db_health_reports_missing_configuration(monkeypatch):
    def fail_database():
        raise DatabaseConfigurationError(["MYSQL_USER"])

    monkeypatch.setattr(app_module, "get_db_connection", fail_database)
    app = create_app()

    with app.test_client() as test_client:
        response = test_client.get("/api/db-health")

    assert response.status_code == 503
    assert "MYSQL_USER" in response.json["message"]


def test_registration_rejects_duplicate_origin(client):
    response = client.post(
        "/api/auth/register",
        headers={"Origin": "https://untrusted.example"},
        json={
            "full_name": "Alice Student",
            "email": "alice@example.com",
            "password": "StrongPass123",
            "confirm_password": "StrongPass123",
        },
    )

    assert response.status_code == 403
    assert response.json["error_code"] == "forbidden"


def test_json_api_rejects_non_object_bodies(client):
    response = client.post("/api/auth/login", json=["alice@example.com", "StrongPass123"])

    assert response.status_code == 400
    assert response.json["message"] == "Request body must be a JSON object."


def test_app_refuses_missing_or_weak_session_secret(monkeypatch):
    for key in ("short", "change-this-secret-key-in-production", None):
        monkeypatch.setattr(app_module.Config, "SECRET_KEY", key)
        with pytest.raises(RuntimeError, match="SECRET_KEY"):
            app_module.create_app()
