import re

try:
    from .errors import ValidationError
except ImportError:
    from errors import ValidationError


EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def parse_json_body(required_fields=None):
    from flask import request

    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")
    if not isinstance(payload, dict):
        raise ValidationError("Request body must be a JSON object.")
    if required_fields:
        missing = [field for field in required_fields if field not in payload or payload[field] in (None, "")]
        if missing:
            raise ValidationError(f"Missing required fields: {', '.join(missing)}")
    return payload


def validate_email(email):
    if not isinstance(email, str) or not EMAIL_REGEX.match(email.strip()):
        raise ValidationError("Please provide a valid email address.")
    return email.strip().lower()


def validate_string(value, field_name, min_length=1, max_length=500):
    if value is None or not isinstance(value, str):
        raise ValidationError(f"{field_name} must be a string.")
    clean_value = value.strip()
    if len(clean_value) < min_length:
        raise ValidationError(f"{field_name} must be at least {min_length} character(s).")
    if len(clean_value) > max_length:
        raise ValidationError(f"{field_name} must be no longer than {max_length} characters.")
    return clean_value


def validate_password(password):
    if not isinstance(password, str) or len(password) < 8:
        raise ValidationError("Password must be at least 8 characters long.")
    return password
