import mysql.connector
from flask import Blueprint, request, session

try:
    from ..database import get_db
    from ..errors import DatabaseError, NotFoundError, ValidationError
    from ..utils import success_response
    from .auth import login_required, student_required
    from .ideas import list_my_ideas
except ImportError:
    from database import get_db
    from errors import DatabaseError, NotFoundError, ValidationError
    from utils import success_response
    from routes.auth import login_required, student_required
    from routes.ideas import list_my_ideas

bp = Blueprint("student", __name__)


@bp.route("/profile", methods=["GET"])
@login_required
def student_profile():
    return success_response({"profile": None}, message="Student profile endpoint is ready for implementation.")


@bp.route("/ideas", methods=["GET"])
@login_required
def student_ideas():
    return list_my_ideas()


@bp.route("/notifications", methods=["GET"])
@student_required
def student_notifications():
    cursor = get_db().cursor(dictionary=True)
    try:
        cursor.execute(
            """
            SELECT notification_id, idea_id, notification_message, is_read, created_at
            FROM notifications
            WHERE user_id = %s
            ORDER BY created_at DESC, notification_id DESC
            """,
            (session["user_id"],),
        )
        notifications = [
            {
                "notification_id": row["notification_id"],
                "idea_id": row["idea_id"],
                "message": row["notification_message"],
                "is_read": bool(row["is_read"]),
                "created_at": row["created_at"].isoformat()
                if hasattr(row["created_at"], "isoformat")
                else row["created_at"],
            }
            for row in cursor.fetchall()
        ]
        unread_count = sum(not item["is_read"] for item in notifications)
        return success_response(
            {"notifications": notifications, "unread_count": unread_count},
            message="Notifications retrieved successfully.",
        )
    except mysql.connector.Error as error:
        raise DatabaseError("Could not retrieve notifications.") from error
    finally:
        cursor.close()


@bp.route("/notifications/<int:notification_id>", methods=["PATCH"])
@student_required
def update_notification_read_status(notification_id):
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or not isinstance(payload.get("is_read"), bool):
        raise ValidationError("is_read must be true or false.")

    cursor = get_db().cursor(dictionary=True)
    try:
        cursor.execute(
            """
            UPDATE notifications
            SET is_read = %s
            WHERE notification_id = %s AND user_id = %s
            """,
            (payload["is_read"], notification_id, session["user_id"]),
        )
        if cursor.rowcount == 0:
            cursor.execute(
                "SELECT notification_id FROM notifications WHERE notification_id = %s AND user_id = %s",
                (notification_id, session["user_id"]),
            )
            if cursor.fetchone() is None:
                raise NotFoundError("Notification not found.")

        return success_response(
            {"notification_id": notification_id, "is_read": payload["is_read"]},
            message="Notification read status updated.",
        )
    except mysql.connector.Error as error:
        raise DatabaseError("Could not update the notification.") from error
    finally:
        cursor.close()
