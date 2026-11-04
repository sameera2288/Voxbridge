from flask import jsonify


def success_response(data=None, message="Success", status_code=200, meta=None):
    payload = {
        "status": "success",
        "message": message,
    }
    if data is not None:
        payload["data"] = data
    if meta is not None:
        payload["meta"] = meta
    return jsonify(payload), status_code


def error_response(message, status_code=400, error_code="error", details=None):
    payload = {
        "status": "error",
        "message": message,
        "error_code": error_code,
    }
    if details is not None:
        payload["details"] = details
    return jsonify(payload), status_code
