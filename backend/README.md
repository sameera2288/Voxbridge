# IDEAHUB backend

A minimal Flask backend for the IDEAHUB project. The health endpoint is
available at `http://127.0.0.1:5000/api/health`.

## Run the complete IDEAHUB app locally

From the repository root, run `npm run dev:ideahub` in PowerShell, then open
`http://localhost:5173/`. This starts the existing Flask backend and a
dedicated Vite server for `public/ideahub/`; Vite proxies `/api` requests to
Flask so the frontend and API share one browser origin. Both servers use fixed
ports and stop together with `Ctrl+C`.

The existing Vite/TanStack development setup is unchanged. The dedicated
IDEAHUB Vite configuration uses strict port checking and exits rather than
silently switching ports.

## Run on Windows

Open PowerShell in the project root and run these steps. The existing
`backend\.venv` is reused; do not recreate it.

1. Create your local environment file from the example:

   ```powershell
   if (-not (Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
   notepad backend\.env
   ```

   Set valid MySQL connection settings and a random `SECRET_KEY` of at least 32
   characters, then save and close it. Do not share or commit `backend\.env`.
   `SESSION_COOKIE_SECURE=false` is for local HTTP development only; set it to
   `true` behind HTTPS in deployment.

The browser frontend must be served from an origin listed in
`FRONTEND_ORIGINS`. State-changing API calls require that allowed `Origin`.

2. In MySQL Workbench, open and execute `backend\sql\create_database.sql` to
   create the database, then open and execute
   `backend\sql\ideahub_schema.sql` to create its tables. The schema uses
   `CREATE TABLE IF NOT EXISTS` and does not drop existing tables or data.

3. Install the backend dependencies into the existing virtual environment:

   ```powershell
   .\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
   ```

4. Start both development servers:

   ```powershell
   npm run dev:ideahub
   ```

5. In a browser, open `http://localhost:5173/`. To check the database connection:

   ```powershell
   Invoke-RestMethod http://127.0.0.1:5000/api/db-health
   ```

   A successful response has `status: ok`. On failure, the endpoint returns
   HTTP 503 with a safe configuration or connection message; detailed
   connector diagnostics are written to the Flask terminal. The health endpoint
   remains available at `http://127.0.0.1:5000/api/health`. Stop both servers
   with `Ctrl+C` in the startup window.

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
- The backend refuses to start without a sufficiently long `SECRET_KEY`.

## Idea API

All idea endpoints require a logged-in student session cookie. The API gets
the student ID from that session; clients must not send an owner ID.

### Submit an idea

`POST /api/ideas`

Send JSON when there is no attachment:

```json
{
  "title": "Campus garden",
  "description": "Create a shared garden for students on campus.",
  "category": "Campus Life",
  "tags": ["green", "community"]
}
```

For an attachment, send `multipart/form-data` with the same fields (tags may
be a comma-separated string) and one file field named `attachment` or `image`.
Allowed file extensions are PNG, JPEG, GIF, WebP, PDF, DOC/DOCX, and PPT/PPTX;
the maximum request size is 10 MB. Files are stored under `backend/uploads/`
using generated names, and only the relative path is stored in MySQL.

### Browse and retrieve ideas

- `GET /api/ideas` — list ideas with student name, status, tags, attachment
  path, timestamps, like/comment counts, and the current student's like state.
- `GET /api/ideas?q=<term>&category=<category>&tag=<tag>&status=<status>&sort=<sort>&page=<n>&per_page=<n>`
  — search title, description, and tags with partial terms; combine optional
  exact category, tag, and status filters; and sort/paginate results.
- `GET /api/ideas/<idea_id>` — retrieve one idea with the same details.
- `GET /api/ideas/mine` — list the logged-in student's submissions.
- `GET /api/student/ideas` — alias for the student's submissions.

### Edit and delete

- `PATCH /api/ideas/<idea_id>` — update one or more of `title`,
  `description`, `category`, or `tags`; a new attachment can also be uploaded.
- `PUT /api/ideas/<idea_id>` — replace the title, description, and category;
  tags may also be supplied.
- `DELETE /api/ideas/<idea_id>` — delete the student's own idea.

Only the owner may edit or delete an idea, and only while its status is
`Pending`. Attempts to modify another student's idea return 404; attempts to
modify a reviewed idea return 409. Invalid input returns a 400 JSON error,
and unauthenticated requests return 401.

## Likes and comments API

These endpoints require an authenticated student session.

- `POST /api/ideas/<idea_id>/like` — like an available idea. Repeating the
  request is safe and does not add another like.
- `DELETE /api/ideas/<idea_id>/like` — remove the current student's like;
  repeating this request is also safe.
- Idea feed and detail responses include `like_count`,
  `comment_count`, and `liked_by_current_user`.
- `GET /api/ideas/<idea_id>/comments` — list comments in creation order with
  each author's name and the created/updated timestamps.
- `POST /api/ideas/<idea_id>/comments` — create a comment with JSON
  `{"comment_text": "Your comment"}`. Text must contain 1–2000 characters.
- `PATCH /api/comments/<comment_id>` (or `PUT`) — edit your own comment with
  the same JSON field.
- `DELETE /api/comments/<comment_id>` — delete your own comment.

The database's unique `(user_id, idea_id)` constraint prevents duplicate
likes, while transactions and idempotent insert/delete operations keep repeat
requests safe. Comment edit and delete operations verify ownership using the
authenticated session.

## Student notifications

- `GET /api/student/notifications` — returns the logged-in student's
  notifications with message, idea ID, creation date, read status, and
  `unread_count`.
- `PATCH /api/student/notifications/<notification_id>` — mark a notification
  read or unread with JSON `{"is_read": true}` or `{"is_read": false}`.

Both endpoints require a student session. Notification ownership is applied
in the database query, so students cannot view or update another student's
notifications. Admin status changes insert the owner's notification in the
same MySQL transaction as the idea status update.

## Admin API

Admin endpoints re-check the caller's role from the `users` table on every
request; the role value in a client session is not used as the authorization
source. Public registration continues to create student accounts only.

- `GET /api/admin/dashboard` — counts students, all ideas by status, likes,
  and comments.
- `GET /api/admin/ideas` — list all submissions. Optional query parameters:
  `q` searches title, description, and tags using partial matches;
  `status` accepts `Pending`, `Accepted`, or `Rejected`; `category` and `tag`
  filter by exact value; `sort` accepts `most_liked` (default), `newest`, `oldest`,
  or `most_commented`; `page` defaults to 1 and `per_page` defaults to 20
  (maximum 100). Responses include `meta.pagination` with total results and
  total pages.
- `GET /api/admin/ideas/<idea_id>` — retrieve the full idea and student
  information.
- `PATCH /api/admin/ideas/<idea_id>/status` — accept or reject a pending idea
  with JSON `{"status": "Accepted"}` or `{"status": "Rejected"}`. Reviewed
  ideas cannot be reviewed again.
- `GET /api/admin/students` and `GET /api/admin/students/<user_id>` — view
  student names, email addresses, and registration dates. Password hashes
  are never returned, and these endpoints do not edit student accounts.
