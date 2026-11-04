from flask import request

try:
    from .errors import ValidationError
except ImportError:
    from errors import ValidationError


IDEA_LIST_SELECT = """
    SELECT i.idea_id, i.user_id, i.title, i.description, i.category, i.tags,
           i.attachment_path, i.status, i.created_at, i.updated_at,
           u.full_name AS student_name, u.email AS student_email,
           COALESCE(lc.like_count, 0) AS like_count,
           COALESCE(cc.comment_count, 0) AS comment_count,
           EXISTS(
               SELECT 1 FROM likes AS mine
               WHERE mine.idea_id = i.idea_id AND mine.user_id = %s
           ) AS liked_by_current_user
    FROM ideas AS i
    JOIN users AS u ON u.user_id = i.user_id
    LEFT JOIN (
        SELECT idea_id, COUNT(*) AS like_count
        FROM likes
        GROUP BY idea_id
    ) AS lc ON lc.idea_id = i.idea_id
    LEFT JOIN (
        SELECT idea_id, COUNT(*) AS comment_count
        FROM comments
        GROUP BY idea_id
    ) AS cc ON cc.idea_id = i.idea_id
"""

SORT_ORDER = {
    "most_liked": "like_count DESC, i.created_at DESC, i.idea_id DESC",
    "popular": "like_count DESC, i.created_at DESC, i.idea_id DESC",
    "newest": "i.created_at DESC, i.idea_id DESC",
    "oldest": "i.created_at ASC, i.idea_id DESC",
    "most_commented": "comment_count DESC, i.created_at DESC, i.idea_id DESC",
    "commented": "comment_count DESC, i.created_at DESC, i.idea_id DESC",
}
ALLOWED_STATUSES = {"Pending", "Accepted", "Rejected"}
DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100


def parse_idea_list_params(*, owner_id=None):
    status = request.args.get("status", "").strip()
    category = request.args.get("category", "").strip()
    tag = request.args.get("tag", "").strip().lower()
    search = request.args.get("q", "").strip()
    sort = request.args.get("sort", "most_liked").strip().lower()
    page = _positive_int_arg("page", 1)
    page_size = _positive_int_arg("per_page", DEFAULT_PAGE_SIZE)

    if status and status not in ALLOWED_STATUSES:
        raise ValidationError("Status must be Pending, Accepted, or Rejected.")
    if category and len(category) > 50:
        raise ValidationError("Category must be no longer than 50 characters.")
    if tag and len(tag) > 30:
        raise ValidationError("Tag must be no longer than 30 characters.")
    if search and len(search) > 100:
        raise ValidationError("Search text must be no longer than 100 characters.")
    if sort not in SORT_ORDER:
        raise ValidationError("Sort must be most_liked, newest, oldest, or most_commented.")
    if page_size > MAX_PAGE_SIZE:
        raise ValidationError(f"per_page cannot be greater than {MAX_PAGE_SIZE}.")
    if page > 2_147_483_647:
        raise ValidationError("page is too large.")

    clauses = []
    params = []
    if owner_id is not None:
        clauses.append("i.user_id = %s")
        params.append(owner_id)
    if status:
        clauses.append("i.status = %s")
        params.append(status)
    if category:
        clauses.append("i.category = %s")
        params.append(category)
    if tag:
        clauses.append("JSON_CONTAINS(i.tags, JSON_QUOTE(%s))")
        params.append(tag)
    if search:
        clauses.append("(i.title LIKE %s OR i.description LIKE %s OR CAST(i.tags AS CHAR) LIKE %s)")
        term = f"%{search}%"
        params.extend([term, term, term])

    return {
        "where_sql": " WHERE " + " AND ".join(clauses) if clauses else "",
        "where_params": tuple(params),
        "sort_sql": SORT_ORDER[sort],
        "page": page,
        "per_page": page_size,
        "offset": (page - 1) * page_size,
    }


def _positive_int_arg(name, default):
    raw = request.args.get(name)
    if raw is None:
        return default
    try:
        value = int(raw)
    except (TypeError, ValueError) as error:
        raise ValidationError(f"{name} must be a positive integer.") from error
    if value < 1:
        raise ValidationError(f"{name} must be a positive integer.")
    return value


def fetch_idea_page(cursor, params, current_user_id):
    cursor.execute(
        "SELECT COUNT(*) AS total" + " FROM ideas AS i JOIN users AS u ON u.user_id = i.user_id"
        + params["where_sql"],
        params["where_params"],
    )
    total = cursor.fetchone()["total"]
    cursor.execute(
        IDEA_LIST_SELECT
        + params["where_sql"]
        + " ORDER BY "
        + params["sort_sql"]
        + " LIMIT %s OFFSET %s",
        (current_user_id, *params["where_params"], params["per_page"], params["offset"]),
    )
    return cursor.fetchall(), {
        "page": params["page"],
        "per_page": params["per_page"],
        "total": total,
        "total_pages": (total + params["per_page"] - 1) // params["per_page"],
    }
