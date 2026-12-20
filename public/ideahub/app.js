// All state is held in memory for this browser session; reloading restores the demo seed data.
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const SORTS = [
  ["newest", "Newest first"],
  ["most_liked", "Most liked"],
  ["most_commented", "Most discussed"],
  ["oldest", "Oldest first"],
];
const STATUSES = ["New", "Under Review", "Approved", "Rejected", "Implemented", "Resolved"];
const PAGE_SIZE = 20;
const seed = window.VOXBRIDGE_DEMO_DATA;
const users = seed.users.map((user) => ({ ...user }));
let ideas = seed.submissions.map((submission) => ({
  ...submission,
  tags: [...submission.tags],
  likedBy: [...submission.likedBy],
  comments: submission.comments.map((comment) => ({ ...comment })),
}));
let notifications = seed.notifications.map((item) => ({ ...item }));
let adminNotifications = seed.adminNotifications.map((item) => ({ ...item }));
let currentUser = null;
let authMode = "login";
let feedPage = 1;
let minePage = 1;
let adminPage = 1;
let commentId = Math.max(0, ...ideas.flatMap((idea) => idea.comments.map((item) => item.id))) + 1;
let notificationId =
  Math.max(
    0,
    ...notifications.map((item) => item.id),
    ...adminNotifications.map((item) => item.id),
  ) + 1;
let ideaId = Math.max(0, ...ideas.map((idea) => idea.id)) + 1;
let searchTimer;
let activeIdeaId = null;
let feedType = "";
let adminTypeFilter = "";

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
  const name = String(status || "")
    .toLowerCase()
    .replace(/\s+/g, "-");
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
  if (!currentUser || currentUser.role !== "student") return;
  $$(".page").forEach((page) => page.classList.toggle("hidden", page.id !== `page-${name}`));
  $$(".nav-btn").forEach((button) => {
    const active = button.dataset.page === name;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (name === "feed") renderFeed();
  if (name === "mine") renderMine();
  if (name === "notifs") renderNotifications();
  if (name === "profile") renderProfile();
}

function setAuthMode(mode) {
  authMode = mode;
  $$("[data-auth]").forEach((tab) => {
    const active = tab.dataset.auth === mode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-pressed", String(active));
  });
  $("#reg-name").classList.toggle("hidden", mode !== "register");
  $("#reg-name-field").classList.toggle("hidden", mode !== "register");
  $("#reg-name").required = mode === "register";
  $("#auth-confirm").classList.toggle("hidden", mode !== "register");
  $("#auth-confirm-field").classList.toggle("hidden", mode !== "register");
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
  $(".auth-card").dataset.authView = view;
  setMessage($("#auth-feedback"));
  if (focus) {
    window.requestAnimationFrame(() => {
      $(view === "admin" ? "#admin-auth-email" : "#auth-email").focus();
    });
  }
}

function enterAs(user) {
  currentUser = user;
  setMessage($("#auth-feedback"));
  if (user.role === "admin") {
    showView("admin");
    $("#admin-date").textContent = new Intl.DateTimeFormat("en", {
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(new Date());
    renderDashboard();
    renderAdminIdeas();
  } else {
    $("#student-name").textContent = user.name;
    $("#student-avatar").textContent = user.name.charAt(0).toUpperCase();
    showView("student");
    showPage("feed");
    updateNotificationCount();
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

$("#auth-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const email = $("#auth-email").value.trim().toLowerCase();
  const password = $("#auth-password").value;
  if (authMode === "register") {
    const name = $("#reg-name").value.trim();
    if (password.length < 6) {
      setMessage($("#auth-feedback"), "Choose a password with at least 6 characters.", "error");
      return;
    }
    if (password !== $("#auth-confirm").value) {
      setMessage($("#auth-feedback"), "Passwords do not match.", "error");
      return;
    }
    if (users.some((user) => user.email.toLowerCase() === email)) {
      setMessage($("#auth-feedback"), "An account with this email already exists.", "error");
      return;
    }
    const user = {
      id: Math.max(...users.map((item) => item.id)) + 1,
      name,
      email,
      password,
      role: "student",
      department: "General",
      year: "New student",
    };
    users.push(user);
    adminNotifications.unshift({
      id: notificationId++,
      message: `${name} created a student account.`,
      createdAt: new Date().toISOString(),
    });
    enterAs(user);
    return;
  }
  const user = users.find(
    (item) => item.email.toLowerCase() === email && item.password === password,
  );
  if (!user || user.role !== "student") {
    setMessage($("#auth-feedback"), "Invalid student email or password.", "error");
    return;
  }
  enterAs(user);
});

$("#admin-auth-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const email = $("#admin-auth-email").value.trim().toLowerCase();
  const password = $("#admin-auth-password").value;
  const user = users.find(
    (item) => item.email.toLowerCase() === email && item.password === password,
  );
  if (!user || user.role !== "admin") {
    setMessage($("#auth-feedback"), "Invalid admin email or password.", "error");
    return;
  }
  enterAs(user);
});

function logout() {
  currentUser = null;
  activeIdeaId = null;
  closeModal();
  $("#auth-form").reset();
  $("#admin-auth-form").reset();
  setAuthMode("login");
  showAuthPanel("student", false);
  showView("auth");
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

if (localStorage.getItem("voxbridge-theme") === "dark") document.body.classList.add("dark");
$$(".theme-toggle").forEach((button) =>
  button.addEventListener("click", () => {
    document.body.classList.toggle("dark");
    const dark = document.body.classList.contains("dark");
    localStorage.setItem("voxbridge-theme", dark ? "dark" : "light");
    $$(".theme-toggle").forEach((item) => item.setAttribute("aria-pressed", String(dark)));
  }),
);
$$(".theme-toggle").forEach((button) =>
  button.setAttribute("aria-pressed", String(document.body.classList.contains("dark"))),
);

function fillSelect(element, items, allLabel) {
  if (!element) return;
  const current = element.value;
  element.innerHTML = `${allLabel ? `<option value="">${esc(allLabel)}</option>` : ""}${items
    .map((item) => `<option value="${esc(item)}">${esc(item)}</option>`)
    .join("")}`;
  if ([...element.options].some((option) => option.value === current)) element.value = current;
}

const categories = window.VOXBRIDGE_CATEGORIES;
fillSelect($("#feed-category"), categories, "All categories");
fillSelect($("#admin-category"), categories, "All categories");
fillSelect($("#f-cat"), categories);
$$(".sort-select").forEach((select) => {
  select.innerHTML = SORTS.map(
    ([value, label]) => `<option value="${value}">${label}</option>`,
  ).join("");
  select.value = select.id === "feed-sort" ? "most_liked" : "newest";
});
fillSelect($("#feed-status"), STATUSES, "All statuses");
fillSelect($("#admin-status"), STATUSES, "All statuses");
$("#f-cat").value = "Academics";

$("#profile-logout").addEventListener("click", logout);
$$("[data-feed-type]").forEach((button) =>
  button.addEventListener("click", () => {
    feedType = button.dataset.feedType;
    $$("[data-feed-type]").forEach((item) => item.classList.toggle("active", item === button));
    renderFeed(1);
  }),
);
$$("[data-admin-type]").forEach((button) =>
  button.addEventListener("click", () => {
    adminTypeFilter = button.dataset.adminType;
    $$("[data-admin-type]").forEach((item) => item.classList.toggle("active", item === button));
    $("#admin-heading").textContent = adminTypeFilter
      ? `${adminTypeFilter} submissions`
      : "Submission overview";
    $("#admin-queue-heading").textContent = adminTypeFilter
      ? `${adminTypeFilter} submissions`
      : "All submissions";
    renderAdminIdeas(1);
  }),
);

function addNotification(userId, message) {
  notifications.unshift({
    id: notificationId++,
    userId,
    message,
    createdAt: new Date().toISOString(),
    isRead: false,
  });
}

function makeCard(idea, mine = false) {
  const canEdit = mine && idea.authorId === currentUser?.id && idea.status === "New";
  const liked = idea.likedBy.includes(currentUser?.id);
  return `<article class="card">
    <div class="card-head"><span class="submission-type type-${esc(idea.type.toLowerCase())}">${esc(idea.type)}</span>${badge(idea.status)}</div>
    <h3>${esc(idea.title)}</h3><p>${esc(idea.description)}</p>
    <span class="cat">${esc(idea.category)}</span>
    <div class="tags">${idea.tags.map((tag) => `<span>#${esc(tag)}</span>`).join("")}</div>
    ${idea.attachment ? `<p class="card-attachment">${icon("attachment")}<span>${esc(idea.attachment)}</span></p>` : ""}
    <div class="meta"><span class="meta-avatar" aria-hidden="true">${esc(idea.author.charAt(0).toUpperCase())}</span><b>${esc(idea.author)}</b><span>·</span><span>${formatDate(idea.createdAt)}</span></div>
    <div class="card-actions">
      <button class="like ${liked ? "on" : ""}" type="button" data-like="${idea.id}" aria-label="${liked ? "Unlike" : "Like"} ${esc(idea.title)}" aria-pressed="${liked}">${icon("heart")}<span>${idea.likedBy.length} likes</span></button>
      <button type="button" data-view="${idea.id}" aria-label="View Submission Details for ${esc(idea.title)}">${icon("comment")}<span>${idea.comments.length} comments</span></button>
      ${canEdit ? `<button class="edit" type="button" data-edit="${idea.id}">${icon("edit")}<span>Edit</span></button><button class="btn ghost sm" type="button" data-delete-idea="${idea.id}">Delete</button>` : ""}
      ${mine && !canEdit ? `<button class="more-button" type="button" data-view="${idea.id}">Details <span aria-hidden="true">→</span></button>` : ""}
    </div>
  </article>`;
}

function sortIdeas(items, sort) {
  const sorted = [...items];
  if (sort === "newest") sorted.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  else if (sort === "oldest") sorted.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  else if (sort === "most_commented")
    sorted.sort(
      (a, b) => b.comments.length - a.comments.length || b.likedBy.length - a.likedBy.length,
    );
  else
    sorted.sort(
      (a, b) =>
        b.likedBy.length - a.likedBy.length || new Date(b.createdAt) - new Date(a.createdAt),
    );
  return sorted;
}

function paginate(items, page) {
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  return {
    items: items.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    page: currentPage,
    totalPages,
    total: items.length,
  };
}

function renderPagination(container, pageInfo, onPage) {
  if (!pageInfo || pageInfo.totalPages < 2) {
    container.innerHTML = pageInfo ? `<span class="muted">${pageInfo.total} results</span>` : "";
    return;
  }
  container.innerHTML = `<button class="btn ghost sm" type="button" data-page-number="${pageInfo.page - 1}" ${pageInfo.page <= 1 ? "disabled" : ""}>Previous</button>
    <span class="muted">Page ${pageInfo.page} of ${pageInfo.totalPages} · ${pageInfo.total} results</span>
    <button class="btn ghost sm" type="button" data-page-number="${pageInfo.page + 1}" ${pageInfo.page >= pageInfo.totalPages ? "disabled" : ""}>Next</button>`;
  container
    .querySelectorAll("[data-page-number]")
    .forEach((button) =>
      button.addEventListener("click", () => onPage(Number(button.dataset.pageNumber))),
    );
}

function renderFeed(page = 1) {
  feedPage = page;
  const query = $("#feed-search").value.trim().toLowerCase();
  const matches = ideas.filter((idea) => {
    const text = [idea.title, idea.description, idea.author, idea.category, idea.type, ...idea.tags]
      .join(" ")
      .toLowerCase();
    return (
      (!query || text.includes(query)) &&
      (!feedType || idea.type === feedType) &&
      (!$("#feed-category").value || idea.category === $("#feed-category").value) &&
      (!$("#feed-status").value || idea.status === $("#feed-status").value)
    );
  });
  $("#feed-total").textContent = ideas.length;
  $("#feed-discussions").textContent = ideas.reduce(
    (total, item) => total + item.comments.length,
    0,
  );
  $("#feed-resolved").textContent = ideas.filter((item) =>
    ["Resolved", "Implemented"].includes(item.status),
  ).length;
  const result = paginate(sortIdeas(matches, $("#feed-sort").value), feedPage);
  feedPage = result.page;
  $("#feed-list").innerHTML =
    result.items.map((idea) => makeCard(idea)).join("") ||
    `<div class="empty-state"><span class="empty-symbol">↗</span><h3>No submissions match those filters</h3><p>Try a different search or category, or start a new conversation with your campus.</p><button class="btn accent" type="button" data-page="submit">Start a submission</button></div>`;
  renderPagination($("#feed-pagination"), result, renderFeed);
  setMessage($("#feed-feedback"));
}

function renderMine(page = 1) {
  minePage = page;
  const mine = ideas
    .filter((idea) => idea.authorId === currentUser.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  $("#mine-summary").innerHTML =
    `<div><b>${mine.length}</b><span>total</span></div><div><b>${mine.filter((item) => ["New", "Under Review"].includes(item.status)).length}</b><span>in progress</span></div><div><b>${mine.filter((item) => ["Resolved", "Implemented"].includes(item.status)).length}</b><span>resolved</span></div>`;
  const result = paginate(mine, minePage);
  minePage = result.page;
  $("#mine-list").innerHTML =
    result.items.map((idea) => makeCard(idea, true)).join("") ||
    `<div class="empty-state"><span class="empty-symbol">↗</span><h3>Your voice belongs here</h3><p>Start by sharing a concern, suggestion, request or idea with your campus community.</p><button class="btn accent" type="button" data-page="submit">Create your first submission</button></div>`;
  renderPagination($("#mine-pagination"), result, renderMine);
}

function resetForm() {
  $("#idea-form").reset();
  $("#edit-id").value = "";
  $("#f-cat").value = "Academics";
  $("#form-title").textContent = "Share with your campus";
  setMessage($("#idea-feedback"));
}

function startEdit(id) {
  const idea = ideas.find((item) => item.id === id);
  if (!idea || idea.authorId !== currentUser?.id || idea.status !== "New") return;
  $("#edit-id").value = idea.id;
  $("#f-title").value = idea.title;
  $("#f-desc").value = idea.description;
  $("#f-cat").value = idea.category;
  $("#f-tags").value = idea.tags.join(", ");
  $(`input[name="submission-type"][value="${idea.type}"]`).checked = true;
  $("#form-title").textContent = "Edit your submission";
  showPage("submit");
}

function deleteIdea(id) {
  const idea = ideas.find((item) => item.id === id);
  if (
    !idea ||
    idea.authorId !== currentUser?.id ||
    idea.status !== "New" ||
    !window.confirm("Delete this new submission?")
  )
    return;
  ideas = ideas.filter((item) => item.id !== id);
  renderMine();
  renderFeed();
  setMessage($("#mine-feedback"), "Your submission was deleted.", "success");
}

$("#idea-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const id = Number($("#edit-id").value);
  const editing = ideas.find((idea) => idea.id === id);
  if (editing && (editing.authorId !== currentUser?.id || editing.status !== "New")) {
    setMessage($("#idea-feedback"), "Only your own new submissions can be edited.", "error");
    return;
  }
  const title = $("#f-title").value.trim();
  const description = $("#f-desc").value.trim();
  const type = $('input[name="submission-type"]:checked')?.value;
  const file = $("#f-file").files[0];
  const tags = [
    ...new Set(
      $("#f-tags")
        .value.split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ];
  if (!title || !description || !type || !categories.includes($("#f-cat").value)) {
    setMessage(
      $("#idea-feedback"),
      "Choose a submission type and category, then add a title and description.",
      "error",
    );
    return;
  }
  if (editing) {
    Object.assign(editing, {
      title,
      description,
      type,
      category: $("#f-cat").value,
      tags,
      attachment: file?.name || editing.attachment,
    });
  } else {
    const idea = {
      id: ideaId++,
      title,
      description,
      type,
      authorId: currentUser.id,
      author: currentUser.name,
      category: $("#f-cat").value,
      tags,
      status: "New",
      likedBy: [],
      comments: [],
      createdAt: new Date().toISOString(),
      attachment: file?.name || null,
      adminResponse: "",
    };
    ideas.unshift(idea);
    adminNotifications.unshift({
      id: notificationId++,
      message: `${currentUser.name} shared a ${type.toLowerCase()}: “${title}”.`,
      createdAt: idea.createdAt,
    });
  }
  resetForm();
  showPage("mine");
  setMessage(
    $("#mine-feedback"),
    editing
      ? "Your submission was updated."
      : "Your submission was shared with the community for review.",
    "success",
  );
});

function toggleLike(id) {
  const idea = ideas.find((item) => item.id === id);
  if (!idea) return;
  const likedIndex = idea.likedBy.indexOf(currentUser.id);
  if (likedIndex === -1) idea.likedBy.push(currentUser.id);
  else idea.likedBy.splice(likedIndex, 1);
  renderFeed();
  if (!$("#page-mine").classList.contains("hidden")) renderMine();
  if (!$("#modal").classList.contains("hidden")) openIdea(id);
}

function renderNotifications() {
  const mine = notifications.filter((item) => item.userId === currentUser?.id);
  $("#notif-list").innerHTML =
    mine
      .map(
        (item) => `<li>
      <span class="notification-copy"><span class="notification-mark" aria-hidden="true">↗</span><span>${esc(item.message)}</span></span><small>${formatDate(item.createdAt)}</small>
      <button class="btn ghost sm" type="button" data-read="${item.id}" data-is-read="${item.isRead}">${item.isRead ? "Mark unread" : "Mark read"}</button>
    </li>`,
      )
      .join("") ||
    "<li><span class='muted'>No updates yet. When the college team responds, you’ll find it here.</span></li>";
  updateNotificationCount();
}

function updateNotificationCount() {
  const unread = notifications.filter(
    (item) => item.userId === currentUser?.id && !item.isRead,
  ).length;
  $("#notif-count").textContent = unread || "";
  $("#notif-count").setAttribute("aria-label", `${unread} unread notifications`);
}

function setNotificationRead(id) {
  const item = notifications.find((notification) => notification.id === id);
  if (!item || item.userId !== currentUser?.id) return;
  item.isRead = !item.isRead;
  renderNotifications();
}

function openIdea(id, admin = false) {
  const idea = ideas.find((item) => item.id === id);
  if (!idea || (admin && currentUser?.role !== "admin")) return;
  activeIdeaId = id;
  const student = users.find((user) => user.id === idea.authorId);
  const liked = idea.likedBy.includes(currentUser?.id);
  $("#modal-body").innerHTML = `
    <div class="card-head"><span class="submission-type type-${esc(idea.type.toLowerCase())}">${esc(idea.type)}</span>${badge(idea.status)}</div>
    <span class="cat">${esc(idea.category)}</span>
    <h2 id="modal-heading">${esc(idea.title)}</h2><p>${esc(idea.description)}</p>
    <div class="tags">${idea.tags.map((tag) => `<span>#${esc(tag)}</span>`).join("")}</div>
    <p class="meta">Shared by <b>${esc(idea.author)}</b> · ${formatDate(idea.createdAt)} · ${idea.likedBy.length} likes</p>
    ${idea.attachment ? `<p><b>Attachment:</b> ${esc(idea.attachment)}</p>` : ""}
    ${idea.adminResponse ? `<section class="admin-response-box"><h3>Response from the college team</h3><p>${esc(idea.adminResponse)}</p></section>` : ""}
    ${
      admin
        ? `<section class="student-details"><h3>Student information</h3><p><b>Name:</b> ${esc(student?.name || idea.author)}</p><p><b>Email:</b> ${esc(student?.email || "")}</p><p><b>Department:</b> ${esc(student?.department || "Not provided")}</p><p><b>Year:</b> ${esc(student?.year || "Not provided")}</p></section>
          <h3>Comments (${idea.comments.length})</h3><ul class="comments">${idea.comments.map((comment) => `<li><b>${esc(comment.author)}:</b> ${esc(comment.text)} <small>${formatDate(comment.createdAt)}</small></li>`).join("") || "<li class='muted'>No comments yet.</li>"}</ul>
          <label for="modal-status">Manage status</label><select id="modal-status" data-modal-status="${idea.id}">${STATUSES.map((status) => `<option ${idea.status === status ? "selected" : ""}>${status}</option>`).join("")}</select>
          <form id="admin-response-form" class="admin-response-form"><label for="admin-response-text">${idea.adminResponse ? "Update your response" : "Respond to the student"}</label><textarea id="admin-response-text" maxlength="1500" placeholder="Share an update, next step or decision…" required>${esc(idea.adminResponse || "")}</textarea><button class="btn accent" type="submit">${idea.adminResponse ? "Update response" : "Send response"} <span aria-hidden="true">→</span></button></form>`
        : `<button type="button" class="like ${liked ? "on" : ""}" data-like="${idea.id}" aria-pressed="${liked}">${icon("heart")}<span>${liked ? "Unlike" : "Like"} · ${idea.likedBy.length}</span></button>
          <h3>Comments (${idea.comments.length})</h3>
          <ul class="comments">${
            idea.comments
              .map(
                (
                  comment,
                ) => `<li><b>${esc(comment.author)}:</b> ${esc(comment.text)} <small>${formatDate(comment.createdAt)}</small>
            ${comment.authorId === currentUser?.id ? `<button class="btn ghost sm" type="button" data-edit-comment="${comment.id}">Edit</button><button class="btn ghost sm" type="button" data-delete-comment="${comment.id}">Delete</button>` : ""}
          </li>`,
              )
              .join("") || "<li class='muted'>No comments yet.</li>"
          }</ul>
          <form id="comment-form" class="row"><label class="sr-only" for="comment-text">Write a comment</label><input id="comment-text" maxlength="2000" placeholder="Write a comment…" required /><button class="btn primary" type="submit">Post</button></form>`
    }`;
  $("#modal").classList.remove("hidden");
  $("#modal-close").focus();
}

function renderProfile() {
  if (currentUser?.role !== "student") return;
  const mySubmissions = ideas.filter((idea) => idea.authorId === currentUser.id).length;
  $("#profile-name").textContent = currentUser.name;
  $("#profile-avatar").textContent = currentUser.name.charAt(0).toUpperCase();
  $("#profile-email").textContent = currentUser.email;
  $("#profile-department").textContent = currentUser.department || "Department not provided";
  $("#profile-year").textContent = currentUser.year || "Not provided";
  $("#profile-submissions").textContent = mySubmissions;
}

function closeModal() {
  $("#modal").classList.add("hidden");
  activeIdeaId = null;
}
$("#modal-close").addEventListener("click", closeModal);
$("#modal").addEventListener("click", (event) => {
  if (event.target.id === "modal") closeModal();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#modal").classList.contains("hidden")) closeModal();
});

$("#modal-body").addEventListener("submit", (event) => {
  if (event.target.id === "admin-response-form") {
    event.preventDefault();
    const idea = ideas.find((item) => item.id === activeIdeaId);
    const response = $("#admin-response-text").value.trim();
    if (!idea || currentUser?.role !== "admin") return;
    if (!response) {
      setMessage($("#admin-feedback"), "Add a response before sending it to the student.", "error");
      return;
    }
    idea.adminResponse = response;
    addNotification(
      idea.authorId,
      `The college team responded to your submission “${idea.title}”.`,
    );
    adminNotifications.unshift({
      id: notificationId++,
      message: `${currentUser.name} responded to “${idea.title}”.`,
      createdAt: new Date().toISOString(),
    });
    renderDashboard();
    openIdea(idea.id, true);
    setMessage($("#admin-feedback"), "Response sent and student notified.", "success");
    return;
  }
  if (event.target.id !== "comment-form") return;
  event.preventDefault();
  const idea = ideas.find((item) => item.id === activeIdeaId);
  const text = $("#comment-text").value.trim();
  if (!idea || !text) return;
  idea.comments.push({
    id: commentId++,
    text,
    authorId: currentUser.id,
    author: currentUser.name,
    createdAt: new Date().toISOString(),
  });
  openIdea(idea.id);
  renderFeed();
  if (!$("#page-mine").classList.contains("hidden")) renderMine();
});

function editComment(id) {
  const idea = ideas.find((item) => item.id === activeIdeaId);
  const comment = idea?.comments.find((item) => item.id === id);
  if (!comment || comment.authorId !== currentUser?.id) return;
  const text = window.prompt("Update your comment:", comment.text);
  if (text === null) return;
  if (!text.trim()) {
    window.alert("A comment cannot be empty.");
    return;
  }
  comment.text = text.trim();
  openIdea(idea.id);
}

function deleteComment(id) {
  const idea = ideas.find((item) => item.id === activeIdeaId);
  const comment = idea?.comments.find((item) => item.id === id);
  if (!comment || comment.authorId !== currentUser?.id || !window.confirm("Delete this comment?"))
    return;
  idea.comments = idea.comments.filter((item) => item.id !== id);
  openIdea(idea.id);
  renderFeed();
  if (!$("#page-mine").classList.contains("hidden")) renderMine();
}

document.addEventListener("click", (event) => {
  const target = event.target.closest("button");
  if (!target) return;
  if (target.dataset.page) showPage(target.dataset.page);
  if (target.dataset.like) toggleLike(Number(target.dataset.like));
  if (target.dataset.view) openIdea(Number(target.dataset.view));
  if (target.dataset.edit) startEdit(Number(target.dataset.edit));
  if (target.dataset.deleteIdea) deleteIdea(Number(target.dataset.deleteIdea));
  if (target.dataset.read) setNotificationRead(Number(target.dataset.read));
  if (target.dataset.editComment) editComment(Number(target.dataset.editComment));
  if (target.dataset.deleteComment) deleteComment(Number(target.dataset.deleteComment));
  if (target.dataset.adminView) openIdea(Number(target.dataset.adminView), true);
});

function filteredAdminIdeas() {
  const query = $("#admin-search").value.trim().toLowerCase();
  const matches = ideas.filter((idea) => {
    const student = users.find((user) => user.id === idea.authorId);
    const text = [
      idea.title,
      idea.description,
      idea.author,
      student?.email,
      idea.category,
      idea.type,
      ...idea.tags,
    ]
      .join(" ")
      .toLowerCase();
    return (
      (!query || text.includes(query)) &&
      (!adminTypeFilter || idea.type === adminTypeFilter) &&
      (!$("#admin-category").value || idea.category === $("#admin-category").value) &&
      (!$("#admin-status").value || idea.status === $("#admin-status").value)
    );
  });
  return sortIdeas(matches, $("#admin-sort").value);
}

function renderDashboard() {
  const counts = {
    "Total submissions": ideas.length,
    New: ideas.filter((idea) => idea.status === "New").length,
    "Under review": ideas.filter((idea) => idea.status === "Under Review").length,
    Resolved: ideas.filter((idea) => ["Resolved", "Implemented"].includes(idea.status)).length,
    Students: users.filter((user) => user.role === "student").length,
  };
  $("#stats").innerHTML = Object.entries(counts)
    .map(([label, count]) => {
      const css =
        label === "Total submissions"
          ? "total"
          : label === "Under review"
            ? "pending"
            : label.toLowerCase();
      return `<div class="stat ${css}"><span>${esc(label)}</span><b>${count}</b></div>`;
    })
    .join("");
  $("#admin-total-badge").textContent = ideas.length;
  $("#admin-notification-list").innerHTML =
    adminNotifications
      .slice(0, 8)
      .map(
        (item) =>
          `<li><span>${esc(item.message)}</span><small>${formatDate(item.createdAt)}</small></li>`,
      )
      .join("") || "<li>No recent activity.</li>";
}

function renderAdminIdeas(page = 1) {
  adminPage = page;
  const result = paginate(filteredAdminIdeas(), adminPage);
  adminPage = result.page;
  $("#admin-table").innerHTML =
    result.items
      .map(
        (idea) => `<tr>
      <td class="submission-cell"><button type="button" data-admin-view="${idea.id}">${esc(idea.title)}</button><small>${esc(idea.type)}</small></td>
      <td class="student-cell">${esc(idea.author)}<small>${esc(users.find((user) => user.id === idea.authorId)?.department || "Student")}</small></td>
      <td>${esc(idea.category)}</td>
      <td>${idea.likedBy.length} likes · ${idea.comments.length} comments</td>
      <td>${formatDate(idea.createdAt)}</td><td>${badge(idea.status)}</td>
      <td><select aria-label="Update status for ${esc(idea.title)}" data-status-id="${idea.id}">${STATUSES.map((status) => `<option ${idea.status === status ? "selected" : ""}>${status}</option>`).join("")}</select></td>
    </tr>`,
      )
      .join("") ||
    `<tr><td colspan="7" class="muted">No submissions match those filters.</td></tr>`;
  $("#admin-table")
    .querySelectorAll("[data-status-id]")
    .forEach((select) =>
      select.addEventListener("change", () =>
        updateIdeaStatus(Number(select.dataset.statusId), select.value),
      ),
    );
  renderPagination($("#admin-pagination"), result, renderAdminIdeas);
}

function updateIdeaStatus(id, status) {
  if (currentUser?.role !== "admin" || !STATUSES.includes(status)) return;
  const idea = ideas.find((item) => item.id === id);
  if (!idea || idea.status === status) return;
  idea.status = status;
  addNotification(idea.authorId, `Your submission “${idea.title}” is now ${status.toLowerCase()}.`);
  adminNotifications.unshift({
    id: notificationId++,
    message: `${currentUser.name} moved “${idea.title}” to ${status.toLowerCase()}.`,
    createdAt: new Date().toISOString(),
  });
  renderDashboard();
  renderAdminIdeas(adminPage);
  setMessage($("#admin-feedback"), `Submission moved to ${status.toLowerCase()}.`, "success");
  if (!$("#modal").classList.contains("hidden") && activeIdeaId === id) openIdea(id, true);
}

$("#modal-body").addEventListener("change", (event) => {
  if (event.target.matches("[data-modal-status]"))
    updateIdeaStatus(Number(event.target.dataset.modalStatus), event.target.value);
});

["#feed-search", "#admin-search"].forEach((selector) =>
  $(selector).addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (selector === "#feed-search") renderFeed();
      else renderAdminIdeas(1);
    }, 200);
  }),
);
["#feed-category", "#feed-status", "#feed-sort"].forEach((selector) =>
  $(selector).addEventListener("change", () => renderFeed()),
);
["#admin-category", "#admin-status", "#admin-sort"].forEach((selector) =>
  $(selector).addEventListener("change", () => renderAdminIdeas(1)),
);

showView("auth");
setAuthMode("login");
showAuthPanel("student", false);
