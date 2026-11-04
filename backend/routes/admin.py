from flask import Blueprint

try:
    from ..utils import success_response
except ImportError:
    from utils import success_response

bp = Blueprint("admin", __name__)


@bp.route("/dashboard", methods=["GET"])
def admin_dashboard():
    return success_response({"stats": {}}, message="Admin dashboard endpoint is ready for implementation.")


@bp.route("/ideas", methods=["GET"])
def admin_ideas():
    return success_response([], message="Admin ideas endpoint is ready for implementation.")


@bp.route("/ideas/<int:idea_id>/status", methods=["PATCH"])
def update_idea_status(idea_id):
    return success_response({"idea_id": idea_id}, message="Status update endpoint is ready for implementation.")
