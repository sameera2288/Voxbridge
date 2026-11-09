import mysql.connector
from flask import g

try:
    from .config import Config
except ImportError:
    from config import Config


class DatabaseConfigurationError(Exception):
    def __init__(self, missing_settings):
        self.missing_settings = missing_settings
        super().__init__("Missing MySQL settings: " + ", ".join(missing_settings))


def get_db_connection():
    missing_settings = [
        name
        for name, value in (
            ("MYSQL_HOST", Config.MYSQL_HOST),
            ("MYSQL_USER", Config.MYSQL_USER),
            ("MYSQL_DATABASE", Config.MYSQL_DATABASE),
        )
        if not value
    ]
    if missing_settings:
        raise DatabaseConfigurationError(missing_settings)

    connection = mysql.connector.connect(
        host=Config.MYSQL_HOST,
        port=Config.MYSQL_PORT,
        user=Config.MYSQL_USER,
        password=Config.MYSQL_PASSWORD,
        database=Config.MYSQL_DATABASE,
        charset="utf8mb4",
        autocommit=True,
        connection_timeout=10,
    )
    return connection


def get_db():
    if "db" not in g:
        g.db = get_db_connection()
    return g.db


def close_db(_error=None):
    db = g.pop("db", None)
    if db is not None and db.is_connected():
        db.close()
