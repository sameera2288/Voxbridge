import os

from flask import Flask
from flask.testing import FlaskClient
from werkzeug.datastructures import Headers

os.environ.setdefault("SECRET_KEY", "test-only-secret-key-with-at-least-32-chars")
os.environ.setdefault("SESSION_COOKIE_SECURE", "false")


class LocalOriginTestClient(FlaskClient):
    def open(self, *args, **kwargs):
        headers = Headers(kwargs.pop("headers", None))
        headers.setdefault("Origin", "http://localhost:5173")
        kwargs["headers"] = headers
        return super().open(*args, **kwargs)


Flask.test_client_class = LocalOriginTestClient
