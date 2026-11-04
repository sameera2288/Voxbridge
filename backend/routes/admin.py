import json

import mysql.connector
from flask import Blueprint, request, session

try:
    from ..database import get_db
    from ..errors import ConflictError, DatabaseError, NotFoundError, ValidationError
    from ..utils import success_response
    from ..validation import validate_string
    from .auth import admin_required
except ImportError:
    from database import get_db
    from errors import ConflictError, DatabaseError, NotFoundError, ValidationError
    from utils import success_response
    from validation import validate_string
    from routes.auth import admin_required

bp = Blueprint("admin", __name__)

IDEA_SELECT = """
    SELECT i.idea_id, i.user_id, i.title, i.description, i.category, i.tags,
           i.attachment_path, i.status, i.created_at, i.updated_at,
           u.full_name AS student_name, u.email AS student_email,
           (SELECT COUNT(*) FROM likes AS l WHERE l.idea_id = i.idea_id) AS like_count,
           (SELECT COUNT(*) FROM comments AS c WHERE c.idea_id = i.idea_id) AS comment_count
    FROM ideas AS i
    JOIN users AS u ON u.user_id = i.user_id
"""
STATISTICS_QUERY = """
    SELECT
        (SELECT COUNT(*) FROM users WHERE role = 'student') AS total_students,
        (SELECT COUNT(*) FROM ideas) AS total_ideas,
        (SELECT COUNT(*) FROM ideas WHERE status = 'Pending') AS pending_ideas,
        (SELECT COUNT(*) FROM ideas WHERE status = 'Accepted') AS accepted_ideas,
        (SELECT COUNT(*) FROM ideas WHERE status = 'Rejected') AS rejected_ideas,
        (SELECT COUNT(*) FROM likes) AS total_likes,
        (SELECT COUNT(*) FROM comments) AS total_comments
"""
ALLOWED_STATUSES = {"Pending", "Accepted", "Rejected"}
SORTS = {
    "popular": "like_count DESC, i.created_at DESC, i.idea_id DESC",
    "newest": "i.created_at DESC, i.idea_id DESC",
    "oldest": "i.created_at ASC, i.idea_id ASC",
}


def _format_timestamp(value):
    return value.isoformat() if hasattr(value, "isoformat") else value


def _serialize_idea(row):
    tags = row["tags"]
    if isinstance(tags, str):
        try:
            tags = json.loads(tags)
        except json.JSONDecodeError as error:
            raise DatabaseError("The stored idea data is invalid.") from error
    if not isinstance(tags, list):
        raise DatabaseError("The stored idea tags are invalid.")

    return {
        "idea_id": row["idea_id"],
        "title": row["title"],
        "description": row["description"],
        "category": row["category"],
        "tags": tags,
        "attachment_path": row["attachment_path"],
        "status": row["status"],
        "created_at": _format_timestamp(row["created_at"]),
        "updated_at": _format_timestamp(row["updated_at"]),
        "like_count": row["like_count"],
        "comment_count": row["comment_count"],
        "student": {
            "user_id": row["user_id"],
            "full_name": row["student_name"],
            "email": row["student_email"],
        },
    }


def _get_idea(cursor, idea_id, *, for_update=False):
    cursor.execute(
        IDEA_SELECT + " WHERE i.idea_id = %s" + (" FOR UPDATE" if for_update else ""),
        (idea_id,),
    )
    return cursor.fetchone()


@bp.route("/dashboard", methods=["GET"])
@admin_required
def admin_dashboard():
    cursor = get_db().cursor(dictionary=True)
    try:
        cursor.execute(STATISTICS_QUERY)
        stats = cursor.fetchone()
        return success_response({"stats": stats}, message="Dashboard statistics retrieved successfully.")
    except mysql.connector.Error as error:
        raise DatabaseError("Could not retrieve dashboard statistics.") from error
    finally:
        cursor.close()


@bp.route("/ideas", methods=["GET"])
@admin_required
def admin_ideas():
    status = request.args.get("status", "").strip()
    category = request.args.get("category", "").strip()
    search = request.args.get("q", "").strip()
    sort = request.args.get("sort", "newest").strip().lower()

    if status and status not in ALLOWED_STATUSES:
        raise ValidationError("Status must be Pending, Accepted, or Rejected.")
    if category:
        category = validate_string(category, "Category", max_length=50)
    if search and len(search) > 100:
        raise ValidationError("Search text must be no longer than 100 characters.")
    if sort not in SORTS:
        raise ValidationError("Sort must be popular, newest, or oldest.")

    clauses = []
    params = []
    if status:
        clauses.append("i.status = %s")
        params.append(status)
    if category:
        clauses.append("i.category = %s")
        params.append(category)
    if search:
        clauses.append(
            "(i.title LIKE %s OR i.description LIKE %s OR i.category LIKE %s OR u.full_name LIKE %s OR u.email LIKE %s)"
        )
        term = f"%{search}%"
        params.extend([term] * 5)

    query = IDEA_SELECT
    if clauses:
        query += " WHERE " + " AND ".join(clauses)
    query += " ORDER BY " + SORTS[sort]

    cursor = get_db().cursor(dictionary=True)
    try:
        cursor.execute(query, tuple(params))
        ideas = [_serialize_idea(row) for row in cursor.fetchall()]
        return success_response(ideas, message="Ideas retrieved successfully.")
    except mysql.connector.Error as error:
        raise DatabaseError("Could not retrieve ideas.") from error
    finally:
        cursor.close()


@bp.route("/ideas/<int:idea_id>", methods=["GET"])
@admin_required
def admin_idea_details(idea_id):
    cursor = get_db().cursor(dictionary=True)
    try:
        idea = _get_idea(cursor, idea_id)
        if idea is None:
            raise NotFoundError("Idea not found.")
        return success_response({"idea": _serialize_idea(idea)}, message="Idea details retrieved successfully.")
    except mysql.connector.Error as error:
        raise DatabaseError("Could not retrieve the idea.") from error
    finally:
        cursor.close()


@bp.route("/ideas/<int:idea_id>/status", methods=["PATCH"])
@admin_required
def update_idea_status(idea_id):
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or "status" not in payload:
        raise ValidationError("A status is required.")
    status = payload["status"]
    if not isinstance(status, str) or status not in {"Accepted", "Rejected"}:
        raise ValidationError("Status must be Accepted or Rejected.")

    connection = get_db()
    cursor = connection.cursor(dictionary=True)
    try:
        connection.start_transaction()
        existing = _get_idea(cursor, idea_id, for_update=True)
        if existing is None:
            raise NotFoundError("Idea not found.")
        if existing["status"] != "Pending":
            raise ConflictError("Only pending ideas can be reviewed.")

        cursor.execute(
            "UPDATE ideas SET status = %s WHERE idea_id = %s AND status = 'Pending'",
            (status, idea_id),
        )
        if cursor.rowcount != 1:
            raise ConflictError("The idea changed and could not be reviewed. Please try again.")

        updated = _get_idea(cursor, idea_id)
        connection.commit()
        return success_response(
            {"idea": _serialize_idea(updated)},
            message=f"Idea {status.lower()} successfully.",
        )
    except mysql.connector.Error as error:
        raise DatabaseError("Could not update the idea status.") from error
    finally:
        cursor.close()
        if connection.in_transaction:
            connection.rollback()


@bp.route("/students", methods=["GET"])
@admin_required
def admin_students():
    cursor = get_db().cursor(dictionary=True)
    try:
        cursor.execute(
            """
            SELECT user_id, full_name, email, registered_at
            FROM users
            WHERE role = 'student'
            ORDER BY registered_at DESC, user_id DESC
            """
        )
        students = [
            {
                "user_id": row["user_id"],
                "full_name": row["full_name"],
                "email": row["email"],
                "registered_at": _format_timestamp(row["registered_at"]),
            }
            for row in cursor.fetchall()
        ]
        return success_response(students, message="Students retrieved successfully.")
    except mysql.connector.Error as error:
        raise DatabaseError("Could not retrieve student accounts.") from error
    finally:
        cursor.close()


@bp.route("/students/<int:user_id>", methods=["GET"])
@admin_required
def admin_student_details(user_id):
    cursor = get_db().cursor(dictionary=True)
    try:
        cursor.execute(
            """
            SELECT user_id, full_name, email, registered_at
            FROM users
            WHERE user_id = %s AND role = 'student'
            """,
            (user_id,),
        )
        student = cursor.fetchone()
        if student is None:
            raise NotFoundError("Student not found.")
        result = {
            "user_id": student["user_id"],
            "full_name": student["full_name"],
            "email": student["email"],
            "registered_at": _format_timestamp(student["registered_at"]),
        }
        return success_response({"student": result}, message="Student details retrieved successfully.")
    except mysql.connector.Error as error:
        raise DatabaseError("Could not retrieve the student account.") from error
    finally:
        cursor.close()
