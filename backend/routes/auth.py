from flask import Blueprint

try:
    from ..utils import success_response
    from ..validation import parse_json_body, validate_email, validate_password, validate_string
except ImportError:
    from utils import success_response
    from validation import parse_json_body, validate_email, validate_password, validate_string

bp = Blueprint("auth", __name__)


@bp.route("/register", methods=["POST"])
def register_user():
    payload = parse_json_body(["full_name", "email", "password"])
    full_name = validate_string(payload["full_name"], "Full name", min_length=2, max_length=150)
    email = validate_email(payload["email"])
    validate_password(payload["password"])

    return success_response(
        {
            "user": {
                "full_name": full_name,
                "email": email,
                "role": "student",
            }
        },
        message="User registration endpoint is ready for implementation.",
    )


@bp.route("/login", methods=["POST"])
def login_user():
    payload = parse_json_body(["email", "password"])
    email = validate_email(payload["email"])
    validate_password(payload["password"])

    return success_response(
        {"email": email},
        message="Login endpoint is ready for implementation.",
    )


@bp.route("/me", methods=["GET"])
def get_current_user():
    return success_response({}, message="Authenticated user endpoint is ready for implementation.")
