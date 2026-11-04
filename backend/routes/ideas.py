import json
import logging
from pathlib import Path
from uuid import uuid4

import mysql.connector
from flask import Blueprint, current_app, request, session
from werkzeug.utils import secure_filename

try:
    from ..database import get_db
    from ..errors import ConflictError, DatabaseError, NotFoundError, ValidationError
    from ..idea_listing import fetch_idea_page, parse_idea_list_params
    from ..utils import success_response
    from ..validation import parse_json_body, validate_string
    from .auth import login_required, student_required
except ImportError:
    from database import get_db
    from errors import ConflictError, DatabaseError, NotFoundError, ValidationError
    from idea_listing import fetch_idea_page, parse_idea_list_params
    from utils import success_response
    from validation import parse_json_body, validate_string
    from routes.auth import login_required, student_required

bp = Blueprint("ideas", __name__)
logger = logging.getLogger(__name__)

ALLOWED_ATTACHMENT_EXTENSIONS = {
    ".doc",
    ".docx",
    ".gif",
    ".jpeg",
    ".jpg",
    ".pdf",
    ".png",
    ".ppt",
    ".pptx",
    ".webp",
}
EDITABLE_FIELDS = {"title", "description", "category", "tags"}
IDEA_SELECT = """
    SELECT i.idea_id, i.user_id, i.title, i.description, i.category, i.tags,
           i.attachment_path, i.status, i.created_at, i.updated_at,
           u.full_name AS student_name,
           (SELECT COUNT(*) FROM likes AS l WHERE l.idea_id = i.idea_id) AS like_count,
           (SELECT COUNT(*) FROM comments AS c WHERE c.idea_id = i.idea_id) AS comment_count,
           EXISTS(
               SELECT 1 FROM likes AS mine
               WHERE mine.idea_id = i.idea_id AND mine.user_id = %s
           ) AS liked_by_current_user
    FROM ideas AS i
    JOIN users AS u ON u.user_id = i.user_id
"""


def _format_timestamp(value):
    return value.isoformat() if hasattr(value, "isoformat") else value


def _serialize_idea(row):
    if row is None:
        return None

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
        "liked_by_current_user": bool(row["liked_by_current_user"]),
        "student": {
            "user_id": row["user_id"],
            "full_name": row["student_name"],
        },
    }


def _read_payload(required_fields=()):
    if request.mimetype == "multipart/form-data":
        payload = request.form.to_dict()
        missing = [field for field in required_fields if not payload.get(field)]
        if missing:
            raise ValidationError(f"Missing required fields: {', '.join(missing)}")
        return payload
    return parse_json_body(required_fields)


def _normalize_tags(value):
    if isinstance(value, str):
        tags = [tag.strip().lower() for tag in value.split(",") if tag.strip()]
    elif isinstance(value, list):
        if any(not isinstance(tag, str) for tag in value):
            raise ValidationError("Tags must be a list of strings.")
        tags = [tag.strip().lower() for tag in value if tag.strip()]
    else:
        raise ValidationError("Tags must be a list of strings or a comma-separated string.")

    if len(tags) > 20:
        raise ValidationError("No more than 20 tags may be provided.")
    if any(len(tag) > 30 for tag in tags):
        raise ValidationError("Each tag must be no longer than 30 characters.")
    return list(dict.fromkeys(tags))


def _validate_fields(payload, *, partial=False, allow_empty=False):
    allowed_fields = EDITABLE_FIELDS
    unknown_fields = set(payload) - allowed_fields
    if unknown_fields:
        raise ValidationError(f"Unsupported field(s): {', '.join(sorted(unknown_fields))}.")

    required = set() if partial else {"title", "description", "category"}
    missing = [field for field in required if not payload.get(field)]
    if missing:
        raise ValidationError(f"Missing required fields: {', '.join(sorted(missing))}")
    if partial and not payload and not allow_empty:
        raise ValidationError("Provide at least one idea field to update.")

    validated = {}
    if "title" in payload:
        validated["title"] = validate_string(payload["title"], "Title", min_length=3, max_length=150)
    if "description" in payload:
        validated["description"] = validate_string(
            payload["description"], "Description", min_length=10, max_length=5000
        )
    if "category" in payload:
        validated["category"] = validate_string(payload["category"], "Category", min_length=2, max_length=50)
    if "tags" in payload:
        validated["tags"] = json.dumps(_normalize_tags(payload["tags"]), ensure_ascii=False)
    return validated


def _save_attachment():
    files = [request.files.get(name) for name in ("attachment", "image")]
    files = [item for item in files if item is not None and item.filename]
    if len(files) > 1:
        raise ValidationError("Upload either an image or an attachment, not both.")
    if not files:
        return None, None

    upload = files[0]
    original_name = secure_filename(upload.filename)
    suffix = Path(original_name).suffix.lower()
    if not original_name or suffix not in ALLOWED_ATTACHMENT_EXTENSIONS:
        raise ValidationError("This attachment type is not allowed.")

    upload_dir = Path(current_app.config["UPLOAD_FOLDER"]).resolve()
    upload_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid4().hex}{suffix}"
    destination = upload_dir / stored_name
    upload.save(destination)
    return f"uploads/{stored_name}", destination


def _remove_saved_file(path):
    if path is not None:
        try:
            path.unlink(missing_ok=True)
        except OSError:
            logger.exception("Could not remove an uncommitted idea attachment.")


def _fetch_idea(cursor, idea_id, user_id, *, for_update=False):
    suffix = " FOR UPDATE" if for_update else ""
    cursor.execute(
        IDEA_SELECT + " WHERE i.idea_id = %s" + suffix,
        (user_id, idea_id),
    )
    return cursor.fetchone()


def _fetch_my_ideas(cursor, user_id):
    params = parse_idea_list_params(owner_id=user_id)
    rows, pagination = fetch_idea_page(cursor, params, user_id)
    return [_serialize_idea(row) for row in rows], pagination


def _check_owner_and_pending(row, user_id):
    if row is None or row["user_id"] != user_id:
        raise NotFoundError("Idea not found.")
    if row["status"] != "Pending":
        raise ConflictError("Only pending ideas can be changed.")


@bp.route("/ideas", methods=["GET"])
@student_required
def list_ideas():
    cursor = get_db().cursor(dictionary=True)
    try:
        params = parse_idea_list_params()
        rows, pagination = fetch_idea_page(cursor, params, session["user_id"])
        ideas = [_serialize_idea(row) for row in rows]
        return success_response(
            ideas,
            message="Ideas retrieved successfully.",
            meta={"pagination": pagination},
        )
    finally:
        cursor.close()


@bp.route("/ideas/mine", methods=["GET"])
@student_required
def list_my_ideas():
    cursor = get_db().cursor(dictionary=True)
    try:
        ideas, pagination = _fetch_my_ideas(cursor, session["user_id"])
        return success_response(
            ideas,
            message="Your ideas retrieved successfully.",
            meta={"pagination": pagination},
        )
    finally:
        cursor.close()


@bp.route("/ideas", methods=["POST"])
@student_required
def create_idea():
    payload = _read_payload(("title", "description", "category"))
    fields = _validate_fields(payload)
    connection = get_db()
    cursor = connection.cursor(dictionary=True)
    attachment_path = None
    saved_file = None
    committed = False
    try:
        connection.start_transaction()
        attachment_path, saved_file = _save_attachment()
        cursor.execute(
            """
            INSERT INTO ideas (user_id, title, description, category, tags, attachment_path)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (
                session["user_id"],
                fields["title"],
                fields["description"],
                fields["category"],
                fields.get("tags", "[]"),
                attachment_path,
            ),
        )
        idea = _fetch_idea(cursor, cursor.lastrowid, session["user_id"])
        if idea is None:
            raise DatabaseError("The submitted idea could not be retrieved.")
        connection.commit()
        committed = True
        return success_response(
            {"idea": _serialize_idea(idea)},
            message="Idea submitted successfully.",
            status_code=201,
        )
    except mysql.connector.Error as error:
        raise DatabaseError("Could not submit the idea. Please try again.") from error
    finally:
        cursor.close()
        if not committed:
            connection.rollback()
            _remove_saved_file(saved_file)


@bp.route("/ideas/<int:idea_id>", methods=["GET"])
@student_required
def get_idea(idea_id):
    cursor = get_db().cursor(dictionary=True)
    try:
        idea = _fetch_idea(cursor, idea_id, session["user_id"])
        if idea is None:
            raise NotFoundError("Idea not found.")
        return success_response({"idea": _serialize_idea(idea)}, message="Idea retrieved successfully.")
    finally:
        cursor.close()


@bp.route("/ideas/<int:idea_id>", methods=["PUT", "PATCH"])
@student_required
def update_idea(idea_id):
    payload = _read_payload()
    is_partial = request.method == "PATCH"
    fields = _validate_fields(payload, partial=is_partial, allow_empty=bool(request.files))
    connection = get_db()
    cursor = connection.cursor(dictionary=True)
    attachment_path = None
    saved_file = None
    committed = False
    try:
        connection.start_transaction()
        existing = _fetch_idea(cursor, idea_id, session["user_id"], for_update=True)
        _check_owner_and_pending(existing, session["user_id"])
        attachment_path, saved_file = _save_attachment()

        updates = dict(fields)
        if attachment_path is not None:
            updates["attachment_path"] = attachment_path
        if not updates:
            raise ValidationError("Provide at least one idea field to update.")

        set_clause = ", ".join(f"{field} = %s" for field in updates)
        cursor.execute(
            f"UPDATE ideas SET {set_clause} WHERE idea_id = %s",
            (*updates.values(), idea_id),
        )
        idea = _fetch_idea(cursor, idea_id, session["user_id"])
        connection.commit()
        committed = True
        return success_response({"idea": _serialize_idea(idea)}, message="Idea updated successfully.")
    except mysql.connector.Error as error:
        raise DatabaseError("Could not update the idea. Please try again.") from error
    finally:
        cursor.close()
        if not committed:
            connection.rollback()
            _remove_saved_file(saved_file)


@bp.route("/ideas/<int:idea_id>", methods=["DELETE"])
@student_required
def delete_idea(idea_id):
    connection = get_db()
    cursor = connection.cursor(dictionary=True)
    try:
        connection.start_transaction()
        existing = _fetch_idea(cursor, idea_id, session["user_id"], for_update=True)
        _check_owner_and_pending(existing, session["user_id"])
        cursor.execute(
            "DELETE FROM ideas WHERE idea_id = %s AND user_id = %s AND status = 'Pending'",
            (idea_id, session["user_id"]),
        )
        if cursor.rowcount != 1:
            raise ConflictError("The idea changed and could not be deleted. Please try again.")
        connection.commit()
        return success_response({}, message="Idea deleted successfully.")
    except mysql.connector.Error as error:
        raise DatabaseError("Could not delete the idea. Please try again.") from error
    finally:
        cursor.close()
        if connection.in_transaction:
            connection.rollback()


@bp.route("/ideas/<int:idea_id>/like", methods=["POST"])
@student_required
def like_idea(idea_id):
    connection = get_db()
    cursor = connection.cursor(dictionary=True)
    try:
        connection.start_transaction()
        cursor.execute("SELECT idea_id FROM ideas WHERE idea_id = %s FOR UPDATE", (idea_id,))
        if cursor.fetchone() is None:
            raise NotFoundError("Idea not found.")
        cursor.execute(
            "INSERT IGNORE INTO likes (user_id, idea_id) VALUES (%s, %s)",
            (session["user_id"], idea_id),
        )
        cursor.execute(
            "SELECT COUNT(*) AS like_count FROM likes WHERE idea_id = %s",
            (idea_id,),
        )
        like_count = cursor.fetchone()["like_count"]
        connection.commit()
        return success_response(
            {"idea_id": idea_id, "like_count": like_count, "liked_by_current_user": True},
            message="Idea liked successfully.",
        )
    except mysql.connector.Error as error:
        raise DatabaseError("Could not like the idea. Please try again.") from error
    finally:
        cursor.close()
        if connection.in_transaction:
            connection.rollback()


@bp.route("/ideas/<int:idea_id>/like", methods=["DELETE"])
@student_required
def unlike_idea(idea_id):
    connection = get_db()
    cursor = connection.cursor(dictionary=True)
    try:
        connection.start_transaction()
        cursor.execute("SELECT idea_id FROM ideas WHERE idea_id = %s FOR UPDATE", (idea_id,))
        if cursor.fetchone() is None:
            raise NotFoundError("Idea not found.")
        cursor.execute(
            "DELETE FROM likes WHERE user_id = %s AND idea_id = %s",
            (session["user_id"], idea_id),
        )
        cursor.execute(
            "SELECT COUNT(*) AS like_count FROM likes WHERE idea_id = %s",
            (idea_id,),
        )
        like_count = cursor.fetchone()["like_count"]
        connection.commit()
        return success_response(
            {"idea_id": idea_id, "like_count": like_count, "liked_by_current_user": False},
            message="Idea unliked successfully.",
        )
    except mysql.connector.Error as error:
        raise DatabaseError("Could not unlike the idea. Please try again.") from error
    finally:
        cursor.close()
        if connection.in_transaction:
            connection.rollback()


@bp.route("/ideas/<int:idea_id>/comments", methods=["GET"])
@student_required
def list_comments(idea_id):
    cursor = get_db().cursor(dictionary=True)
    try:
        cursor.execute("SELECT idea_id FROM ideas WHERE idea_id = %s", (idea_id,))
        if cursor.fetchone() is None:
            raise NotFoundError("Idea not found.")
        cursor.execute(
            """
            SELECT c.comment_id, c.idea_id, c.user_id, c.comment_text,
                   c.created_at, c.updated_at, u.full_name AS author_name
            FROM comments AS c
            JOIN users AS u ON u.user_id = c.user_id
            WHERE c.idea_id = %s
            ORDER BY c.created_at ASC, c.comment_id ASC
            """,
            (idea_id,),
        )
        comments = [
            {
                "comment_id": row["comment_id"],
                "idea_id": row["idea_id"],
                "comment_text": row["comment_text"],
                "created_at": _format_timestamp(row["created_at"]),
                "updated_at": _format_timestamp(row["updated_at"]),
                "author": {"user_id": row["user_id"], "full_name": row["author_name"]},
            }
            for row in cursor.fetchall()
        ]
        return success_response(
            {"comments": comments, "comment_count": len(comments)},
            message="Comments retrieved successfully.",
        )
    finally:
        cursor.close()


@bp.route("/ideas/<int:idea_id>/comments", methods=["POST"])
@student_required
def create_comment(idea_id):
    payload = parse_json_body(["comment_text"])
    text = validate_string(payload["comment_text"], "Comment", min_length=1, max_length=2000)
    connection = get_db()
    cursor = connection.cursor(dictionary=True)
    try:
        connection.start_transaction()
        cursor.execute("SELECT idea_id FROM ideas WHERE idea_id = %s FOR UPDATE", (idea_id,))
        if cursor.fetchone() is None:
            raise NotFoundError("Idea not found.")
        cursor.execute(
            "INSERT INTO comments (user_id, idea_id, comment_text) VALUES (%s, %s, %s)",
            (session["user_id"], idea_id, text),
        )
        comment_id = cursor.lastrowid
        cursor.execute(
            """
            SELECT c.comment_id, c.idea_id, c.user_id, c.comment_text,
                   c.created_at, c.updated_at, u.full_name AS author_name
            FROM comments AS c
            JOIN users AS u ON u.user_id = c.user_id
            WHERE c.comment_id = %s
            """,
            (comment_id,),
        )
        comment = cursor.fetchone()
        connection.commit()
        return success_response(
            {
                "comment": {
                    "comment_id": comment["comment_id"],
                    "idea_id": comment["idea_id"],
                    "comment_text": comment["comment_text"],
                    "created_at": _format_timestamp(comment["created_at"]),
                    "updated_at": _format_timestamp(comment["updated_at"]),
                    "author": {
                        "user_id": comment["user_id"],
                        "full_name": comment["author_name"],
                    },
                }
            },
            message="Comment posted successfully.",
            status_code=201,
        )
    except mysql.connector.Error as error:
        raise DatabaseError("Could not post the comment. Please try again.") from error
    finally:
        cursor.close()
        if connection.in_transaction:
            connection.rollback()


@bp.route("/comments/<int:comment_id>", methods=["PUT", "PATCH"])
@student_required
def update_comment(comment_id):
    payload = parse_json_body(["comment_text"])
    text = validate_string(payload["comment_text"], "Comment", min_length=1, max_length=2000)
    connection = get_db()
    cursor = connection.cursor(dictionary=True)
    try:
        connection.start_transaction()
        cursor.execute(
            "SELECT comment_id, idea_id, user_id FROM comments WHERE comment_id = %s FOR UPDATE",
            (comment_id,),
        )
        comment = cursor.fetchone()
        if comment is None or comment["user_id"] != session["user_id"]:
            raise NotFoundError("Comment not found.")
        cursor.execute(
            "UPDATE comments SET comment_text = %s WHERE comment_id = %s",
            (text, comment_id),
        )
        cursor.execute(
            """
            SELECT c.comment_id, c.idea_id, c.user_id, c.comment_text,
                   c.created_at, c.updated_at, u.full_name AS author_name
            FROM comments AS c
            JOIN users AS u ON u.user_id = c.user_id
            WHERE c.comment_id = %s
            """,
            (comment_id,),
        )
        updated = cursor.fetchone()
        connection.commit()
        return success_response(
            {
                "comment": {
                    "comment_id": updated["comment_id"],
                    "idea_id": updated["idea_id"],
                    "comment_text": updated["comment_text"],
                    "created_at": _format_timestamp(updated["created_at"]),
                    "updated_at": _format_timestamp(updated["updated_at"]),
                    "author": {
                        "user_id": updated["user_id"],
                        "full_name": updated["author_name"],
                    },
                }
            },
            message="Comment updated successfully.",
        )
    except mysql.connector.Error as error:
        raise DatabaseError("Could not update the comment. Please try again.") from error
    finally:
        cursor.close()
        if connection.in_transaction:
            connection.rollback()


@bp.route("/comments/<int:comment_id>", methods=["DELETE"])
@student_required
def delete_comment(comment_id):
    connection = get_db()
    cursor = connection.cursor(dictionary=True)
    try:
        connection.start_transaction()
        cursor.execute(
            "SELECT comment_id, user_id FROM comments WHERE comment_id = %s FOR UPDATE",
            (comment_id,),
        )
        comment = cursor.fetchone()
        if comment is None or comment["user_id"] != session["user_id"]:
            raise NotFoundError("Comment not found.")
        cursor.execute("DELETE FROM comments WHERE comment_id = %s", (comment_id,))
        connection.commit()
        return success_response({}, message="Comment deleted successfully.")
    except mysql.connector.Error as error:
        raise DatabaseError("Could not delete the comment. Please try again.") from error
    finally:
        cursor.close()
        if connection.in_transaction:
            connection.rollback()
