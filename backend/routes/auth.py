from functools import wraps

import mysql.connector
from flask import Blueprint, session
from werkzeug.security import check_password_hash, generate_password_hash

try:
    from ..database import get_db
    from ..errors import ConflictError, DatabaseError, ForbiddenError, UnauthorizedError, ValidationError
    from ..utils import success_response
    from ..validation import parse_json_body, validate_email, validate_password, validate_string
except ImportError:
    from database import get_db
    from errors import ConflictError, DatabaseError, ForbiddenError, UnauthorizedError, ValidationError
    from utils import success_response
    from validation import parse_json_body, validate_email, validate_password, validate_string

bp = Blueprint("auth", __name__)


def login_required(view_func):
    @wraps(view_func)
    def wrapper(*args, **kwargs):
        if not session.get("user_id"):
            raise UnauthorizedError("Authentication required.")
        return view_func(*args, **kwargs)

    return wrapper


def student_required(view_func):
    @wraps(view_func)
    @login_required
    def wrapper(*args, **kwargs):
        if session.get("role") != "student":
            raise ForbiddenError("This endpoint is available to students only.")
        return view_func(*args, **kwargs)

    return wrapper


def admin_required(view_func):
    @wraps(view_func)
    @login_required
    def wrapper(*args, **kwargs):
        cursor = None
        try:
            cursor = get_db().cursor(dictionary=True)
            cursor.execute("SELECT role FROM users WHERE user_id = %s", (session["user_id"],))
            user = cursor.fetchone()
        except mysql.connector.Error as error:
            raise DatabaseError("Could not verify administrator access.") from error
        finally:
            if cursor is not None:
                cursor.close()

        if user is None:
            session.clear()
            raise UnauthorizedError("Authentication required.")
        if user["role"] != "admin":
            raise ForbiddenError("Administrator access is required.")
        return view_func(*args, **kwargs)

    return wrapper


def _user_to_public_dict(user_row):
    return {
        "user_id": user_row["user_id"],
        "full_name": user_row["full_name"],
        "email": user_row["email"],
        "role": user_row["role"],
        "registered_at": user_row["registered_at"],
    }


def _get_user_by_email(email):
    cursor = None
    try:
        cursor = get_db().cursor(dictionary=True)
        cursor.execute(
            "SELECT user_id, full_name, email, password_hash, role, registered_at FROM users WHERE email = %s LIMIT 1",
            (email,),
        )
        return cursor.fetchone()
    except mysql.connector.Error as error:
        raise DatabaseError(
            "Could not access the database. Check MySQL settings in backend/.env."
        ) from error
    finally:
        if cursor is not None:
            cursor.close()


def _get_user_by_id(user_id):
    cursor = None
    try:
        cursor = get_db().cursor(dictionary=True)
        cursor.execute(
            "SELECT user_id, full_name, email, password_hash, role, registered_at FROM users WHERE user_id = %s LIMIT 1",
            (user_id,),
        )
        return cursor.fetchone()
    except mysql.connector.Error as error:
        raise DatabaseError(
            "Could not access the database. Check MySQL settings in backend/.env."
        ) from error
    finally:
        if cursor is not None:
            cursor.close()


@bp.route("/register", methods=["POST"])
def register_user():
    payload = parse_json_body(["full_name", "email", "password", "confirm_password"])
    full_name = validate_string(payload["full_name"], "Full name", min_length=2, max_length=150)
    email = validate_email(payload["email"])
    password = validate_password(payload["password"])
    confirm_password = validate_password(payload["confirm_password"])

    if password != confirm_password:
        raise ValidationError("Passwords do not match.")

    requested_role = payload.get("role")
    if requested_role is not None and requested_role != "student":
        raise ValidationError("Admin role is not allowed during public registration.")

    if _get_user_by_email(email) is not None:
        raise ConflictError("An account with this email already exists.")

    password_hash = generate_password_hash(password)
    db = get_db()
    cursor = db.cursor()
    try:
        cursor.execute(
            "INSERT INTO users (full_name, email, password_hash, role) VALUES (%s, %s, %s, %s)",
            (full_name, email, password_hash, "student"),
        )
    except mysql.connector.IntegrityError as error:
        if error.errno == 1062:
            raise ConflictError("An account with this email already exists.") from error
        raise DatabaseError(
            "Could not register the account. Check MySQL settings in backend/.env."
        ) from error
    except mysql.connector.Error as error:
        raise DatabaseError(
            "Could not register the account. Check MySQL settings in backend/.env."
        ) from error
    finally:
        cursor.close()

    user = _get_user_by_email(email)
    if user is None:
        raise ConflictError("Registration failed. Please try again.")

    return success_response(
        {"user": _user_to_public_dict(user)},
        message="Student registered successfully.",
        status_code=201,
    )


@bp.route("/login", methods=["POST"])
def login_user():
    payload = parse_json_body(["email", "password"])
    email = validate_email(payload["email"])
    password = validate_password(payload["password"])

    user = _get_user_by_email(email)
    if user is None or not check_password_hash(user["password_hash"], password):
        raise ValidationError("Invalid email or password.", status_code=401, error_code="invalid_credentials")

    session.clear()
    session["user_id"] = user["user_id"]
    session["role"] = user["role"]
    session["user_email"] = user["email"]
    session.permanent = True

    return success_response(
        {"user": _user_to_public_dict(user)},
        message="Login successful.",
    )


@bp.route("/logout", methods=["POST"])
@login_required
def logout_user():
    session.clear()
    return success_response({}, message="Logged out successfully.")


@bp.route("/me", methods=["GET"])
@login_required
def get_current_user():
    user = _get_user_by_id(session["user_id"])
    if user is None:
        session.clear()
        raise UnauthorizedError("Authentication required.")

    return success_response({"user": _user_to_public_dict(user)}, message="User profile retrieved successfully.")
