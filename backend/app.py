from flask import Flask, jsonify, request
import mysql.connector

try:
    from .config import Config
    from .database import DatabaseConfigurationError, close_db, get_db_connection
    from .errors import ForbiddenError, register_error_handlers
    from .routes.admin import bp as admin_bp
    from .routes.auth import bp as auth_bp
    from .routes.ideas import bp as ideas_bp
    from .routes.student import bp as student_bp
except ImportError:
    from config import Config
    from database import DatabaseConfigurationError, close_db, get_db_connection
    from errors import ForbiddenError, register_error_handlers
    from routes.admin import bp as admin_bp
    from routes.auth import bp as auth_bp
    from routes.ideas import bp as ideas_bp
    from routes.student import bp as student_bp


def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)
    secret_key = app.config.get("SECRET_KEY")
    if (
        not isinstance(secret_key, str)
        or len(secret_key) < 32
        or secret_key in {"ideahub-dev-secret", "change-this-secret-key-in-production"}
    ):
        raise RuntimeError("Set SECRET_KEY to a random value of at least 32 characters.")
    app.config["JSON_SORT_KEYS"] = False

    @app.before_request
    def validate_request_origin():
        if (
            request.path.startswith("/api/")
            and request.method in {"POST", "PUT", "PATCH", "DELETE"}
            and request.headers.get("Origin") not in app.config["FRONTEND_ORIGINS"]
        ):
            raise ForbiddenError("Requests from this origin are not allowed.")

    @app.after_request
    def add_cors_headers(response):
        origin = request.headers.get("Origin")
        if origin in app.config["FRONTEND_ORIGINS"]:
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
            response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
            response.headers["Access-Control-Allow-Credentials"] = "true"
        if request.method == "OPTIONS":
            response.status_code = 204
        return response

    @app.teardown_appcontext
    def close_db_context(_error):
        close_db(_error)

    register_error_handlers(app)

    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(student_bp, url_prefix="/api/student")
    app.register_blueprint(ideas_bp, url_prefix="/api")
    app.register_blueprint(admin_bp, url_prefix="/api/admin")

    @app.get("/api/health")
    def health():
        return jsonify(status="ok", message="IDEAHUB backend is running")

    @app.get("/api/db-health")
    def db_health():
        connection = None
        try:
            connection = get_db_connection()
            return jsonify(status="ok", message="Database connection successful")
        except DatabaseConfigurationError as error:
            return jsonify(
                status="error",
                message=(
                    "Database configuration is incomplete. Set "
                    + ", ".join(error.missing_settings)
                    + " in backend/.env."
                ),
            ), 503
        except mysql.connector.Error as error:
            app.logger.exception("MySQL database health check failed")
            if error.errno in {1044, 1045}:
                message = (
                    "Database authentication failed. Check MYSQL_USER and "
                    "MYSQL_PASSWORD in backend/.env."
                )
            elif error.errno == 1049:
                message = "Database not found. Check MYSQL_DATABASE in backend/.env."
            else:
                message = "Database connection failed. Check MySQL service and settings in backend/.env."
            return jsonify(status="error", message=message), 503
        finally:
            if connection is not None and connection.is_connected():
                connection.close()

    @app.route("/api", methods=["GET"])
    def api_root():
        return jsonify({"status": "ok", "message": "IDEAHUB API ready"})

    return app


app = create_app()


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=app.config["DEBUG"])
