from flask import jsonify


class APIError(Exception):
    status_code = 500
    error_code = "internal_error"

    def __init__(self, message, status_code=None, error_code=None, details=None):
        super().__init__(message)
        self.message = message
        if status_code is not None:
            self.status_code = status_code
        if error_code is not None:
            self.error_code = error_code
        self.details = details


class ValidationError(APIError):
    status_code = 400
    error_code = "validation_error"


class NotFoundError(APIError):
    status_code = 404
    error_code = "not_found"


class ConflictError(APIError):
    status_code = 409
    error_code = "conflict"


class UnauthorizedError(APIError):
    status_code = 401
    error_code = "unauthorized"


class ForbiddenError(APIError):
    status_code = 403
    error_code = "forbidden"


class DatabaseError(APIError):
    status_code = 500
    error_code = "database_error"


def register_error_handlers(app):
    @app.errorhandler(APIError)
    def handle_api_error(error):
        payload = {
            "status": "error",
            "message": error.message,
            "error_code": error.error_code,
        }
        if error.details is not None:
            payload["details"] = error.details
        return jsonify(payload), error.status_code

    @app.errorhandler(400)
    def handle_bad_request(error):
        return jsonify({"status": "error", "message": "Bad request", "error_code": "bad_request"}), 400

    @app.errorhandler(404)
    def handle_not_found(error):
        return jsonify({"status": "error", "message": "Resource not found", "error_code": "not_found"}), 404

    @app.errorhandler(405)
    def handle_method_not_allowed(error):
        return jsonify({"status": "error", "message": "Method not allowed", "error_code": "method_not_allowed"}), 405

    @app.errorhandler(413)
    def handle_request_too_large(error):
        return jsonify({"status": "error", "message": "Request is too large.", "error_code": "request_too_large"}), 413

    @app.errorhandler(500)
    def handle_internal_error(error):
        app.logger.exception("Unhandled server error")
        return jsonify({"status": "error", "message": "Internal server error", "error_code": "internal_error"}), 500
