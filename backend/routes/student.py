from flask import Blueprint

try:
    from ..utils import success_response
except ImportError:
    from utils import success_response

bp = Blueprint("student", __name__)


@bp.route("/profile", methods=["GET"])
def student_profile():
    return success_response({"profile": None}, message="Student profile endpoint is ready for implementation.")


@bp.route("/ideas", methods=["GET"])
def student_ideas():
    return success_response([], message="Student ideas endpoint is ready for implementation.")


@bp.route("/notifications", methods=["GET"])
def student_notifications():
    return success_response([], message="Student notifications endpoint is ready for implementation.")
