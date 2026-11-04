# IDEAHUB backend

A minimal Flask backend for the IDEAHUB project. The health endpoint is
available at `http://127.0.0.1:5000/api/health`.

## Run on Windows

Open PowerShell in the project root and run these steps. The existing
`backend\.venv` is reused; do not recreate it.

1. Create your local environment file from the example:

   ```powershell
   Copy-Item backend\.env.example backend\.env
   notepad backend\.env
   ```

   Enter your MySQL password in `MYSQL_PASSWORD` and a secure `SECRET_KEY` in
   Notepad, then save and close it. Do not share or commit `backend\.env`.

2. Create the database using MySQL Workbench: open
   `backend\sql\create_database.sql` and execute it. This script creates only
   the `ideahub` database, not tables.

3. Install the backend dependencies into the existing virtual environment:

   ```powershell
   .\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
   ```

4. Start Flask:

   ```powershell
   .\backend\.venv\Scripts\python.exe backend\app.py
   ```

5. In a second PowerShell window, check the database connection:

   ```powershell
   Invoke-RestMethod http://127.0.0.1:5000/api/db-health
   ```

   A successful response has `status: ok`. On failure, the endpoint returns
   HTTP 503 with a generic message; the detailed connector error is in the
   Flask terminal. The existing health endpoint remains available at
   `http://127.0.0.1:5000/api/health`. Stop Flask with `Ctrl+C`.

## Authentication API

The backend uses Flask session cookies for student authentication. User passwords are never stored in plaintext.

### Register a student

`POST /api/auth/register`

Request body:

```json
{
  "full_name": "Jane Student",
  "email": "jane@student.edu",
  "password": "StrongPass123",
  "confirm_password": "StrongPass123"
}
```

Response:

```json
{
  "status": "success",
  "message": "Student registered successfully.",
  "data": {
    "user": {
      "user_id": 1,
      "full_name": "Jane Student",
      "email": "jane@student.edu",
      "role": "student"
    }
  }
}
```

### Log in

`POST /api/auth/login`

Request body:

```json
{
  "email": "jane@student.edu",
  "password": "StrongPass123"
}
```

Response:

```json
{
  "status": "success",
  "message": "Login successful.",
  "data": {
    "user": {
      "user_id": 1,
      "full_name": "Jane Student",
      "email": "jane@student.edu",
      "role": "student"
    }
  }
}
```

### Get authenticated profile

`GET /api/auth/me`

Requires a valid session-cookie login.

### Log out

`POST /api/auth/logout`

Requires a valid session-cookie login.

### Unauthorized access

If no valid session exists, the backend responds with:

```json
{
  "status": "error",
  "message": "Authentication required.",
  "error_code": "unauthorized"
}
```

## Notes

- Registration is restricted to the public student role only.
- Admin role assignment is not allowed through the public registration endpoint.
- The backend never logs raw passwords or authentication tokens.
