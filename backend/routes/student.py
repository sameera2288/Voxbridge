from flask import Blueprint

try:
    from ..utils import success_response
    from .auth import login_required
except ImportError:
    from utils import success_response
    from routes.auth import login_required

bp = Blueprint("student", __name__)


@bp.route("/profile", methods=["GET"])
@login_required
def student_profile():
    return success_response({"profile": None}, message="Student profile endpoint is ready for implementation.")


@bp.route("/ideas", methods=["GET"])
@login_required
def student_ideas():
    return success_response([], message="Student ideas endpoint is ready for implementation.")


@bp.route("/notifications", methods=["GET"])
@login_required
def student_notifications():
    return success_response([], message="Student notifications endpoint is ready for implementation.")
