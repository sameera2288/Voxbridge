// IDEAHUB frontend logic (vanilla JS).
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const SORTS = [
  ["most_liked", "Most Liked"],
  ["newest", "Newest First"],
  ["oldest", "Oldest First"],
  ["most_commented", "Most Commented"],
];
const API_BASE = window.IDEAHUB_API_BASE || `${window.location.origin}/api`;
const PAGE_SIZE = 20;

let authMode = "login";
let currentUser = null;
let previewMode = false;
let feedPage = 1;
let minePage = 1;
let adminPage = 1;
let feedPagination = null;
let adminPagination = null;
let feedItems = [];
let myItems = [];
let adminItems = [];
let notifications = [];
let notificationCount = 0;
let searchTimer = null;

function esc(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? esc(value)
    : new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" }).format(
        date,
      );
}

function icon(name) {
  const paths = {
    heart:
      '<path d="M20.8 8.8c0 5-8.8 10-8.8 10s-8.8-5-8.8-10A4.8 4.8 0 0 1 12 6.1a4.8 4.8 0 0 1 8.8 2.7Z" />',
    comment:
      '<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-9.5A7.5 7.5 0 0 1 10.5 4H12a8 8 0 0 1 8 7.5Z" /><path d="M8 11h8M8 14h5" />',
    edit: '<path d="m15 5 4 4M4 20l4.2-.9L19 8.3a2.1 2.1 0 0 0-3-3L5.2 16.1 4 20Z" />',
    idea: '<path d="M9 18h6M10 21h4M8.5 14.5a6 6 0 1 1 7 0c-.8.6-1.2 1.2-1.3 2h-4.4c-.1-.8-.5-1.4-1.3-2Z" />',
    attachment:
      '<path d="m21.4 11.1-8.9 8.8a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5" />',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ""}</svg>`;
}

function badge(status) {
  const name = String(status || "").toLowerCase();
  return `<span class="badge ${esc(name)}">${esc(status)}</span>`;
}

function setMessage(element, message = "", kind = "info") {
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("hidden", !message);
  element.classList.toggle("error", kind === "error");
  element.classList.toggle("success", kind === "success");
}

function showView(name) {
  $$(".view").forEach((view) => view.classList.toggle("hidden", view.id !== `${name}-view`));
}

function showPage(name) {
  $$(".page").forEach((page) => page.classList.toggle("hidden", page.id !== `page-${name}`));
  $$(".nav-btn").forEach((button) => {
    const active = button.dataset.page === name;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (name === "feed") loadFeed();
  if (name === "mine") loadMine();
  if (name === "notifs") loadNotifications();
}

function handleExpiredSession() {
  currentUser = null;
  showView("auth");
  setAuthMode("login");
  showAuthPanel("student", false);
  setMessage($("#auth-feedback"), "Your session has expired. Please log in again.", "error");
}

async function api(path, options = {}) {
  const { noSessionRedirect = false, ...fetchOptions } = options;
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...fetchOptions,
      credentials: "include",
      headers: {
        ...(fetchOptions.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...fetchOptions.headers,
      },
    });
  } catch {
    throw new Error("Unable to reach IDEAHUB. Check that the backend is running and try again.");
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && currentUser && !noSessionRedirect) handleExpiredSession();
    const error = new Error(payload.message || "The request could not be completed.");
    error.status = response.status;
    throw error;
  }
  return payload;
}

function jsonOptions(method, body) {
  return { method, body: JSON.stringify(body) };
}

function mapIdea(raw) {
  const tags = Array.isArray(raw.tags) ? raw.tags : [];
  return {
    id: raw.idea_id,
    title: raw.title,
    description: raw.description,
    author: raw.student?.full_name || "Student",
    authorId: raw.student?.user_id ?? raw.user_id,
    authorEmail: raw.student?.email || "",
    category: raw.category,
    tags,
    status: raw.status,
    likes: raw.like_count || 0,
    liked: Boolean(raw.liked_by_current_user),
    commentCount: raw.comment_count || 0,
    date: raw.created_at,
    attachment: raw.attachment_path ? raw.attachment_path.split(/[\\/]/).pop() : null,
    comments: [],
  };
}

function fillSelect(element, items, allLabel) {
  if (!element) return;
  const current = element.value;
  element.innerHTML = `${allLabel ? `<option value="">${esc(allLabel)}</option>` : ""}${items
    .map((item) => `<option value="${esc(item)}">${esc(item)}</option>`)
    .join("")}`;
  if ([...element.options].some((option) => option.value === current)) element.value = current;
}

const categories = window.IDEAHUB_CATEGORIES || [
  "Technology",
  "Campus Life",
  "Sustainability",
  "Education",
  "Health",
];
fillSelect($("#feed-category"), categories, "All categories");
fillSelect($("#admin-category"), categories, "All categories");
fillSelect($("#f-cat"), categories);
$$(".sort-select").forEach((select) => {
  select.innerHTML = SORTS.map(
    ([value, label]) => `<option value="${value}">${label}</option>`,
  ).join("");
  select.value = "most_liked";
});
fillSelect($("#feed-tag"), [], "All tags");

/* Authentication */
function setAuthMode(mode) {
  authMode = mode;
  $$("[data-auth]").forEach((tab) => {
    const active = tab.dataset.auth === mode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-pressed", String(active));
  });
  $("#reg-name").classList.toggle("hidden", mode !== "register");
  $("#reg-name").required = mode === "register";
  $("#auth-confirm").classList.toggle("hidden", mode !== "register");
  $("#auth-confirm").required = mode === "register";
  $("#auth-password").autocomplete = mode === "login" ? "current-password" : "new-password";
  $("#student-auth-heading").textContent =
    mode === "login" ? "Student Login" : "Student Registration";
  $("#auth-submit").textContent = mode === "login" ? "Login" : "Create Account";
  setMessage($("#auth-feedback"));
}

function showAuthPanel(view, focus = true) {
  const studentPanel = $("[data-auth-panel='student']");
  const adminPanel = $("[data-auth-panel='admin']");
  studentPanel.classList.toggle("is-active", view === "student");
  adminPanel.classList.toggle("is-active", view === "admin");
  studentPanel.setAttribute("aria-hidden", String(view !== "student"));
  adminPanel.setAttribute("aria-hidden", String(view !== "admin"));
  studentPanel.toggleAttribute("inert", view !== "student");
  adminPanel.toggleAttribute("inert", view !== "admin");
  studentPanel.inert = view !== "student";
  adminPanel.inert = view !== "admin";
  $(".auth-card").dataset.authView = view;
  setMessage($("#auth-feedback"));
  if (focus) {
    window.requestAnimationFrame(() => {
      $(view === "admin" ? "#admin-auth-email" : "#auth-email").focus();
    });
  }
}

$$("[data-auth]").forEach((tab) =>
  tab.addEventListener("click", () => setAuthMode(tab.dataset.auth)),
);
$("#login-as-admin").addEventListener("click", () => showAuthPanel("admin"));
$("#back-to-student-login").addEventListener("click", () => {
  setAuthMode("login");
  showAuthPanel("student");
});

async function enterAs(user, expectedRole = null) {
  if (!["student", "admin"].includes(user.role)) {
    setMessage($("#auth-feedback"), "This account has an unsupported role.", "error");
    return false;
  }
  if (expectedRole && user.role !== expectedRole) {
    const message =
      expectedRole === "admin"
        ? "This account does not have administrator access. Please use Student Login."
        : "This account is an administrator. Please use Admin Login.";
    try {
      await api("/auth/logout", { method: "POST", noSessionRedirect: true });
    } catch (error) {
      setMessage(
        $("#auth-feedback"),
        `${message} The session could not be cleared: ${error.message}`,
        "error",
      );
      return false;
    }
    currentUser = null;
    setMessage($("#auth-feedback"), message, "error");
    return false;
  }

  previewMode = false;
  currentUser = user;
  setMessage($("#auth-feedback"));
  $("#logout").textContent = "Logout";
  if (user.role === "admin") {
    showView("admin");
    adminPage = 1;
    await loadDashboard();
    await loadAdminIdeas();
  } else {
    showView("student");
    showPage("feed");
    await loadUnreadCount();
  }
  return true;
}

$("#dev-home").addEventListener("click", () => {
  previewMode = true;
  currentUser = null;
  $("#logout").textContent = "Back to Login";
  setMessage(
    $("#preview-notice"),
    "Development preview only. Sign in to load data or use authenticated features.",
  );
  showView("student");
  showPage("feed");
});

$("#auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = $("#auth-submit");
  submit.disabled = true;
  const submitLabel = authMode === "login" ? "Login" : "Create Account";
  submit.textContent = "Please wait…";
  setMessage($("#auth-feedback"));
  try {
    if (authMode === "register") {
      const body = {
        full_name: $("#reg-name").value.trim(),
        email: $("#auth-email").value.trim(),
        password: $("#auth-password").value,
        confirm_password: $("#auth-confirm").value,
      };
      await api("/auth/register", { ...jsonOptions("POST", body), noSessionRedirect: true });
    }
    const result = await api("/auth/login", {
      ...jsonOptions("POST", {
        email: $("#auth-email").value.trim(),
        password: $("#auth-password").value,
      }),
      noSessionRedirect: true,
    });
    await enterAs(result.data.user, "student");
  } catch (error) {
    setMessage($("#auth-feedback"), error.message, "error");
  } finally {
    submit.disabled = false;
    submit.textContent = submitLabel;
  }
});

$("#admin-auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = $("#admin-auth-submit");
  submit.disabled = true;
  submit.textContent = "Please wait…";
  setMessage($("#auth-feedback"));
  try {
    const result = await api(
      "/auth/login",
      jsonOptions("POST", {
        email: $("#admin-auth-email").value.trim(),
        password: $("#admin-auth-password").value,
      }),
    );
    await enterAs(result.data.user, "admin");
  } catch (error) {
    setMessage($("#auth-feedback"), error.message, "error");
  } finally {
    submit.disabled = false;
    submit.textContent = "Admin Login";
  }
});

async function logout() {
  if (previewMode) {
    previewMode = false;
    showView("auth");
    setMessage($("#preview-notice"));
    $("#logout").textContent = "Logout";
    return;
  }

  try {
    await api("/auth/logout", { method: "POST" });
  } catch (error) {
    if (error.status === 401) {
      setMessage($("#auth-feedback"), error.message, "error");
      return;
    }
    const target = currentUser?.role === "admin" ? $("#admin-feedback") : $("#feed-feedback");
    setMessage(target, error.message, "error");
    return;
  }
  currentUser = null;
  showView("auth");
  $("#auth-form").reset();
  $("#admin-auth-form").reset();
  setAuthMode("login");
  showAuthPanel("student", false);
  setMessage($("#auth-feedback"), "You have been logged out.", "success");
}
$("#logout").addEventListener("click", logout);
$("#admin-logout").addEventListener("click", logout);

$$(".nav-btn").forEach((button) =>
  button.addEventListener("click", () => showPage(button.dataset.page)),
);
$("#share-idea").addEventListener("click", () => {
  resetForm();
  showPage("submit");
  $("#f-title").focus();
});
$("#cancel-edit").addEventListener("click", resetForm);

/* Theme */
if (localStorage.getItem("ideahub-theme") === "dark") document.body.classList.add("dark");
$$(".theme-toggle").forEach((button) =>
  button.addEventListener("click", () => {
    document.body.classList.toggle("dark");
    const dark = document.body.classList.contains("dark");
    localStorage.setItem("ideahub-theme", dark ? "dark" : "light");
    $$(".theme-toggle").forEach((item) => item.setAttribute("aria-pressed", String(dark)));
  }),
);
$$(".theme-toggle").forEach((button) =>
  button.setAttribute("aria-pressed", String(document.body.classList.contains("dark"))),
);

/* Student ideas */
function card(idea, mine = false) {
  const canEdit = mine && idea.authorId === currentUser?.user_id && idea.status === "Pending";
  const categoryClass = String(idea.category)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `<article class="card">
    <div class="card-head"><span class="cat cat-${esc(categoryClass)}">${esc(idea.category)}</span>${badge(idea.status)}</div>
    <h3>${esc(idea.title)}</h3><p>${esc(idea.description)}</p>
    <div class="tags">${idea.tags.map((tag) => `<span>#${esc(tag)}</span>`).join("")}</div>
    ${idea.attachment ? `<p class="card-attachment">${icon("attachment")}<span>${esc(idea.attachment)}</span></p>` : ""}
    <div class="meta">by <b>${esc(idea.author)}</b> · ${formatDate(idea.date)}</div>
    <div class="card-actions">
      <button class="like ${idea.liked ? "on" : ""}" type="button" data-like="${idea.id}" aria-label="${idea.liked ? "Unlike" : "Like"} ${esc(idea.title)}" aria-pressed="${idea.liked}">${icon("heart")}<span>${idea.likes}</span></button>
      <button type="button" data-view="${idea.id}" aria-label="View ${idea.commentCount} comments on ${esc(idea.title)}">${icon("comment")}<span>${idea.commentCount}</span></button>
      ${canEdit ? `<button class="edit" type="button" data-edit="${idea.id}">${icon("edit")}<span>Edit</span></button>` : ""}
      ${canEdit ? `<button class="btn ghost sm" type="button" data-delete-idea="${idea.id}">Delete</button>` : ""}
      ${mine && !canEdit ? `<span class="muted small">Editing locked</span>` : ""}
    </div>
  </article>`;
}

function queryString(values) {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== "" && value != null) params.set(key, value);
  });
  return params.toString();
}

async function loadFeed(append = false, requestedPage = null) {
  const list = $("#feed-list");
  if (requestedPage !== null) feedPage = requestedPage;
  else if (!append) feedPage = 1;
  list.setAttribute("aria-busy", "true");
  if (!append) list.innerHTML = `<p class="muted">Loading ideas…</p>`;
  setMessage($("#feed-feedback"));
  const query = queryString({
    q: $("#feed-search").value.trim(),
    category: $("#feed-category").value,
    tag: $("#feed-tag").value,
    status: $("#feed-status").value,
    sort: $("#feed-sort").value,
    page: feedPage,
    per_page: PAGE_SIZE,
  });
  try {
    const response = await api(`/ideas?${query}`);
    const pageItems = response.data.map(mapIdea);
    feedItems = append ? [...feedItems, ...pageItems] : pageItems;
    feedPagination = response.meta?.pagination;
    const tags = [...new Set(feedItems.flatMap((idea) => idea.tags))].sort();
    fillSelect($("#feed-tag"), tags, "All tags");
    list.innerHTML =
      feedItems.map((idea) => card(idea)).join("") ||
      `<div class="empty-state">${icon("idea")}<h3>No ideas found just yet</h3><p>Try another search or loosen your filters to discover more.</p></div>`;
    renderPagination($("#feed-pagination"), feedPagination, (page) => {
      loadFeed(page > feedPagination.page, page);
    });
  } catch (error) {
    list.innerHTML = "";
    setMessage($("#feed-feedback"), error.message, "error");
  } finally {
    list.removeAttribute("aria-busy");
  }
}

async function loadMine(page = 1) {
  minePage = page;
  $("#mine-list").setAttribute("aria-busy", "true");
  $("#mine-list").innerHTML = `<p class="muted">Loading your ideas…</p>`;
  try {
    const response = await api(
      `/ideas/mine?${queryString({ page: minePage, per_page: PAGE_SIZE })}`,
    );
    myItems = response.data.map(mapIdea);
    const pagination = response.meta?.pagination;
    $("#mine-list").innerHTML =
      myItems.map((idea) => card(idea, true)).join("") ||
      `<div class="empty-state">${icon("idea")}<h3>Your first idea is waiting</h3><p>Share something that could make campus life better.</p><button class="btn primary" type="button" data-page="submit">Share an Idea</button></div>`;
    renderPagination($("#mine-pagination"), pagination, loadMine);
    setMessage($("#mine-feedback"));
  } catch (error) {
    $("#mine-list").innerHTML = "";
    setMessage($("#mine-feedback"), error.message, "error");
  } finally {
    $("#mine-list").removeAttribute("aria-busy");
  }
}

function resetForm() {
  $("#idea-form").reset();
  $("#edit-id").value = "";
  $("#form-title").textContent = "Submit a New Idea";
  setMessage($("#idea-feedback"));
}

function startEdit(id) {
  const idea = myItems.find((item) => item.id === id);
  if (!idea || idea.authorId !== currentUser?.user_id || idea.status !== "Pending") return;
  $("#edit-id").value = idea.id;
  $("#f-title").value = idea.title;
  $("#f-desc").value = idea.description;
  $("#f-cat").value = idea.category;
  $("#f-tags").value = idea.tags.join(", ");
  $("#form-title").textContent = "Edit Pending Idea";
  showPage("submit");
}

async function deleteIdea(id) {
  if (!window.confirm("Delete this pending idea?")) return;
  try {
    await api(`/ideas/${id}`, { method: "DELETE" });
    await loadMine();
    setMessage($("#mine-feedback"), "Your idea was deleted.", "success");
    if (!$("#page-feed").classList.contains("hidden")) await loadFeed();
  } catch (error) {
    setMessage($("#mine-feedback"), error.message, "error");
  }
}

$("#idea-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = $("#idea-form").querySelector('[type="submit"]');
  const id = $("#edit-id").value;
  submit.disabled = true;
  setMessage($("#idea-feedback"), id ? "Saving changes…" : "Submitting your idea…");
  const form = new FormData();
  form.append("title", $("#f-title").value.trim());
  form.append("description", $("#f-desc").value.trim());
  form.append("category", $("#f-cat").value);
  form.append("tags", $("#f-tags").value);
  if ($("#f-file").files[0]) form.append("attachment", $("#f-file").files[0]);
  try {
    await api(id ? `/ideas/${id}` : "/ideas", {
      method: id ? "PATCH" : "POST",
      body: form,
    });
    resetForm();
    showPage("mine");
    setMessage(
      $("#mine-feedback"),
      id ? "Your idea was updated." : "Your idea was submitted for review.",
      "success",
    );
  } catch (error) {
    setMessage($("#idea-feedback"), error.message, "error");
  } finally {
    submit.disabled = false;
  }
});

async function toggleLike(id, button) {
  const idea = [...feedItems, ...myItems].find((item) => item.id === id);
  if (button) button.disabled = true;
  try {
    const result = await api(`/ideas/${id}/like`, { method: idea?.liked ? "DELETE" : "POST" });
    [feedItems, myItems].forEach((items) =>
      items.forEach((item) => {
        if (item.id === id) {
          item.liked = result.data.liked_by_current_user;
          item.likes = result.data.like_count;
        }
      }),
    );
    if (!$("#page-feed").classList.contains("hidden")) loadFeed();
    if (!$("#page-mine").classList.contains("hidden")) loadMine();
    if (!$("#modal").classList.contains("hidden")) openIdea(id);
  } catch (error) {
    setMessage($("#feed-feedback"), error.message, "error");
  } finally {
    if (button) button.disabled = false;
  }
}

async function loadNotifications() {
  $("#notif-list").innerHTML = `<li class="muted">Loading notifications…</li>`;
  try {
    const result = await api("/student/notifications");
    notifications = result.data.notifications || [];
    notificationCount = result.data.unread_count || 0;
    $("#notif-list").innerHTML =
      notifications
        .map(
          (item) => `<li>
      <span>${esc(item.message)}</span><small>${formatDate(item.created_at)}</small>
      <button class="btn ghost sm" type="button" data-read="${item.notification_id}" data-is-read="${item.is_read}">${item.is_read ? "Mark unread" : "Mark read"}</button>
    </li>`,
        )
        .join("") || "<li>No notifications yet.</li>";
    updateNotificationCount();
  } catch (error) {
    $("#notif-list").innerHTML = `<li>${esc(error.message)}</li>`;
  }
}

async function loadUnreadCount() {
  try {
    const response = await api("/student/notifications");
    notificationCount = response.data.unread_count || 0;
    updateNotificationCount();
  } catch (error) {
    setMessage($("#feed-feedback"), error.message, "error");
  }
}

function updateNotificationCount() {
  $("#notif-count").textContent = notificationCount || "";
  $("#notif-count").setAttribute("aria-label", `${notificationCount} unread notifications`);
}

async function setNotificationRead(id, read) {
  try {
    await api(`/student/notifications/${id}`, jsonOptions("PATCH", { is_read: read }));
    await loadNotifications();
  } catch (error) {
    setMessage($("#notif-feedback"), error.message, "error");
  }
}

/* Idea details and comments */
async function openIdea(id, admin = false) {
  const idea = (admin ? adminItems : [...feedItems, ...myItems]).find((item) => item.id === id);
  if (!idea) return;
  $("#modal-body").innerHTML = `<p class="muted">Loading idea details…</p>`;
  $("#modal").classList.remove("hidden");
  try {
    const result = await api(`${admin ? "/admin" : ""}/ideas/${id}`);
    const detailed = mapIdea(result.data.idea || result.data);
    Object.assign(idea, detailed);
    const commentsResult = admin ? null : await api(`/ideas/${id}/comments`);
    const comments = commentsResult?.data.comments || [];
    idea.commentCount = commentsResult?.data.comment_count ?? idea.commentCount;
    renderIdeaModal(idea, comments, admin);
  } catch (error) {
    $("#modal-body").innerHTML = `<p class="form-feedback error">${esc(error.message)}</p>`;
  }
  $("#modal-close").focus();
}

function renderIdeaModal(idea, comments, admin) {
  const categoryClass = String(idea.category)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  $("#modal-body").innerHTML = `
    <div class="card-head"><span class="cat cat-${esc(categoryClass)}">${esc(idea.category)}</span>${badge(idea.status)}</div>
    <h2>${esc(idea.title)}</h2><p>${esc(idea.description)}</p>
    <div class="tags">${idea.tags.map((tag) => `<span>#${esc(tag)}</span>`).join("")}</div>
    <p class="meta">by <b>${esc(idea.author)}</b> · ${formatDate(idea.date)} · ${idea.likes} likes</p>
    <p><b>Attachment:</b> ${idea.attachment ? `<span>${esc(idea.attachment)}</span>` : "<span class='muted'>None</span>"}</p>
    ${admin ? `<div class="row">Review: ${idea.status === "Pending" ? `<button type="button" class="btn primary" data-setstatus="Accepted" data-idea-id="${idea.id}">Accept</button><button type="button" class="btn ghost" data-setstatus="Rejected" data-idea-id="${idea.id}">Reject</button>` : badge(idea.status)}</div>` : `<button type="button" class="like ${idea.liked ? "on" : ""}" data-like="${idea.id}" aria-pressed="${idea.liked}">${icon("heart")}<span>${idea.liked ? "Unlike" : "Like"}</span></button>`}
    ${admin && idea.authorEmail ? `<p><b>Student email:</b> ${esc(idea.authorEmail)}</p>` : ""}
    ${
      admin
        ? ""
        : `<h3>Comments (${comments.length})</h3>
    <ul class="comments">${
      comments
        .map(
          (
            comment,
          ) => `<li><b>${esc(comment.author?.full_name || "Student")}:</b> ${esc(comment.comment_text)} <small>${formatDate(comment.created_at)}</small>
      ${comment.author?.user_id === currentUser?.user_id ? `<button class="btn ghost sm" data-edit-comment="${comment.comment_id}">Edit</button><button class="btn ghost sm" data-delete-comment="${comment.comment_id}">Delete</button>` : ""}</li>`,
        )
        .join("") || "<li class='muted'>No comments yet.</li>"
    }</ul>
    <form id="comment-form" class="row"><label class="sr-only" for="comment-text">Write a comment</label><input id="comment-text" maxlength="2000" placeholder="Write a comment…" required /><button class="btn primary" type="submit">Post</button></form>`
    }`;
}

async function submitComment(event, ideaId) {
  event.preventDefault();
  const input = $("#comment-text");
  const button = event.currentTarget.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await api(
      `/ideas/${ideaId}/comments`,
      jsonOptions("POST", { comment_text: input.value.trim() }),
    );
    await openIdea(ideaId);
    await refreshVisibleIdeas();
  } catch (error) {
    input.setCustomValidity(error.message);
    input.reportValidity();
    input.setCustomValidity("");
  } finally {
    button.disabled = false;
  }
}

async function editComment(id, ideaId) {
  const text = window.prompt("Update your comment:");
  if (text === null) return;
  try {
    await api(`/comments/${id}`, jsonOptions("PATCH", { comment_text: text.trim() }));
    await openIdea(ideaId);
  } catch (error) {
    window.alert(error.message);
  }
}

async function deleteComment(id, ideaId) {
  if (!window.confirm("Delete this comment?")) return;
  try {
    await api(`/comments/${id}`, { method: "DELETE" });
    await openIdea(ideaId);
    await refreshVisibleIdeas();
  } catch (error) {
    window.alert(error.message);
  }
}

async function refreshVisibleIdeas() {
  if (!$("#page-feed").classList.contains("hidden")) await loadFeed();
  if (!$("#page-mine").classList.contains("hidden")) await loadMine();
}

function closeModal() {
  $("#modal").classList.add("hidden");
}
$("#modal-close").addEventListener("click", closeModal);
$("#modal").addEventListener("click", (event) => {
  if (event.target.id === "modal") closeModal();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#modal").classList.contains("hidden")) closeModal();
});

document.addEventListener("click", (event) => {
  const target = event.target.closest("button");
  if (!target) return;
  if (target.dataset.page) showPage(target.dataset.page);
  if (target.dataset.like) toggleLike(Number(target.dataset.like), target);
  if (target.dataset.view) openIdea(Number(target.dataset.view));
  if (target.dataset.edit) startEdit(Number(target.dataset.edit));
  if (target.dataset.deleteIdea) deleteIdea(Number(target.dataset.deleteIdea));
  if (target.dataset.read)
    setNotificationRead(Number(target.dataset.read), target.dataset.isRead !== "true");
  if (target.dataset.editComment)
    editComment(
      Number(target.dataset.editComment),
      Number($("#modal-body [data-like]")?.dataset.like),
    );
  if (target.dataset.deleteComment)
    deleteComment(
      Number(target.dataset.deleteComment),
      Number($("#modal-body [data-like]")?.dataset.like),
    );
  if (target.dataset.setstatus) reviewIdea(target.dataset.setstatus, Number(target.dataset.ideaId));
});

$("#modal-body").addEventListener("submit", (event) => {
  if (event.target.id === "comment-form")
    submitComment(event, Number($("#modal-body [data-like]")?.dataset.like));
});

/* Search and pagination */
["#feed-search", "#admin-search"].forEach((selector) =>
  $(selector).addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (selector === "#feed-search") loadFeed();
      else {
        adminPage = 1;
        loadAdminIdeas();
      }
    }, 250);
  }),
);
["#feed-category", "#feed-tag", "#feed-status", "#feed-sort"].forEach((selector) =>
  $(selector).addEventListener("change", () => loadFeed()),
);
["#admin-category", "#admin-status", "#admin-sort"].forEach((selector) =>
  $(selector).addEventListener("change", () => {
    adminPage = 1;
    loadAdminIdeas();
  }),
);

function renderPagination(container, pagination, onPage) {
  if (!container) return;
  if (!pagination || pagination.total_pages < 2) {
    container.innerHTML = pagination
      ? `<span class="muted">${pagination.total} results</span>`
      : "";
    return;
  }
  container.innerHTML = `<button class="btn ghost sm" type="button" data-page-number="${pagination.page - 1}" ${pagination.page <= 1 ? "disabled" : ""}>Previous</button>
    <span class="muted">Page ${pagination.page} of ${pagination.total_pages} · ${pagination.total} results</span>
    <button class="btn ghost sm" type="button" data-page-number="${pagination.page + 1}" ${pagination.page >= pagination.total_pages ? "disabled" : ""}>Next</button>`;
  container
    .querySelectorAll("[data-page-number]")
    .forEach((button) =>
      button.addEventListener("click", () => onPage(Number(button.dataset.pageNumber))),
    );
}

/* Admin dashboard */
async function loadDashboard() {
  $("#stats").innerHTML = `<p class="muted">Loading dashboard…</p>`;
  try {
    const result = await api("/admin/dashboard");
    const stats = result.data.stats;
    const entries = [
      ["Students", stats.total_students],
      ["Total Ideas", stats.total_ideas],
      ["Pending", stats.pending_ideas],
      ["Accepted", stats.accepted_ideas],
      ["Rejected", stats.rejected_ideas],
      ["Total Likes", stats.total_likes],
      ["Total Comments", stats.total_comments],
    ];
    $("#stats").innerHTML = entries
      .map(
        ([label, count]) =>
          `<div class="stat"><span>${esc(label)}</span><b>${Number(count || 0)}</b></div>`,
      )
      .join("");
  } catch (error) {
    $("#stats").innerHTML = "";
    setMessage($("#admin-feedback"), error.message, "error");
  }
}

async function loadAdminIdeas() {
  const table = $("#admin-table");
  table.innerHTML = `<tr><td colspan="8" class="muted">Loading submissions…</td></tr>`;
  setMessage($("#admin-feedback"));
  const query = queryString({
    q: $("#admin-search").value.trim(),
    category: $("#admin-category").value,
    status: $("#admin-status").value,
    sort: $("#admin-sort").value,
    page: adminPage,
    per_page: PAGE_SIZE,
  });
  try {
    const result = await api(`/admin/ideas?${query}`);
    adminItems = result.data.map(mapIdea);
    adminPagination = result.meta?.pagination;
    table.innerHTML =
      adminItems
        .map(
          (idea) => `<tr>
      <td><b>${esc(idea.title)}</b></td><td>${esc(idea.author)}</td><td>${esc(idea.category)}</td>
      <td>${idea.likes} likes</td><td>${idea.commentCount} comments</td><td>${formatDate(idea.date)}</td><td>${badge(idea.status)}</td>
      <td class="row"><button class="btn ghost sm" type="button" data-admin-view="${idea.id}">View</button>
      ${idea.status === "Pending" ? `<select aria-label="Review ${esc(idea.title)}" data-status-id="${idea.id}"><option value="">Review…</option><option value="Accepted">Accept</option><option value="Rejected">Reject</option></select>` : ""}</td>
    </tr>`,
        )
        .join("") || `<tr><td colspan="8" class="muted">No ideas match.</td></tr>`;
    table
      .querySelectorAll("[data-admin-view]")
      .forEach((button) =>
        button.addEventListener("click", () => openIdea(Number(button.dataset.adminView), true)),
      );
    table.querySelectorAll("[data-status-id]").forEach((select) =>
      select.addEventListener("change", () => {
        if (select.value) reviewIdea(select.value, Number(select.dataset.statusId));
      }),
    );
    renderPagination($("#admin-pagination"), adminPagination, (page) => {
      adminPage = page;
      loadAdminIdeas();
    });
  } catch (error) {
    table.innerHTML = "";
    setMessage($("#admin-feedback"), error.message, "error");
  }
}

async function reviewIdea(status, ideaId) {
  const id = ideaId;
  if (!id) return;
  try {
    await api(`/admin/ideas/${id}/status`, jsonOptions("PATCH", { status }));
    closeModal();
    await Promise.all([loadDashboard(), loadAdminIdeas()]);
    setMessage($("#admin-feedback"), `Idea marked ${status.toLowerCase()}.`, "success");
  } catch (error) {
    setMessage($("#admin-feedback"), error.message, "error");
  }
}

/* Existing-session restoration */
(async function restoreSession() {
  showView("auth");
  try {
    const result = await api("/auth/me", { noSessionRedirect: true });
    await enterAs(result.data.user);
  } catch (error) {
    if (error.status !== 401) setMessage($("#auth-feedback"), error.message, "error");
  }
})();
