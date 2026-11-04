from flask import Blueprint

try:
    from ..utils import success_response
    from .auth import login_required
    from .ideas import list_my_ideas
except ImportError:
    from utils import success_response
    from routes.auth import login_required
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
@login_required
def student_notifications():
    return success_response([], message="Student notifications endpoint is ready for implementation.")
