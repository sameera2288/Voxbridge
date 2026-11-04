import os
from pathlib import Path

import mysql.connector
from dotenv import load_dotenv
from flask import Flask, current_app, jsonify

load_dotenv(Path(__file__).with_name(".env"))

app = Flask(__name__)
app.config.from_mapping(
    MYSQL_HOST=os.getenv("MYSQL_HOST", "127.0.0.1"),
    MYSQL_PORT=int(os.getenv("MYSQL_PORT", "3306")),
    MYSQL_USER=os.getenv("MYSQL_USER", "root"),
    MYSQL_PASSWORD=os.getenv("MYSQL_PASSWORD", ""),
    MYSQL_DATABASE=os.getenv("MYSQL_DATABASE", "ideahub"),
)


@app.get("/api/health")
def health():
    return jsonify(status="ok", message="IDEAHUB backend is running")


@app.get("/api/db-health")
def db_health():
    connection = None
    try:
        connection = mysql.connector.connect(
            host=current_app.config["MYSQL_HOST"],
            port=current_app.config["MYSQL_PORT"],
            user=current_app.config["MYSQL_USER"],
            password=current_app.config["MYSQL_PASSWORD"],
            database=current_app.config["MYSQL_DATABASE"],
            connection_timeout=5,
        )
        return jsonify(status="ok", message="Database connection successful")
    except mysql.connector.Error:
        current_app.logger.exception("MySQL database health check failed")
        return jsonify(status="error", message="Database connection failed"), 503
    finally:
        if connection is not None and connection.is_connected():
            connection.close()


if __name__ == "__main__":
    app.run(debug=True)
