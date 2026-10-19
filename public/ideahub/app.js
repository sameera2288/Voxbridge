// IDEAHUB frontend logic (vanilla JS). Default sort on both dashboards: Most Liked.
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const SORTS = [
  ["liked", "Most Liked"],
  ["newest", "Newest First"],
  ["oldest", "Oldest First"],
  ["commented", "Most Commented"],
];
const DEFAULT_SORT = "liked";

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function formatDate(date) {
  const value = new Date(`${date}T00:00:00`);
  return Number.isNaN(value.getTime()) ? esc(date) : new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" }).format(value);
}
function icon(name) {
  const paths = {
    heart: '<path d="M20.8 8.8c0 5-8.8 10-8.8 10s-8.8-5-8.8-10A4.8 4.8 0 0 1 12 6.1a4.8 4.8 0 0 1 8.8 2.7Z" />',
    comment: '<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-9.5A7.5 7.5 0 0 1 10.5 4H12a8 8 0 0 1 8 7.5Z" /><path d="M8 11h8M8 14h5" />',
    edit: '<path d="m15 5 4 4M4 20l4.2-.9L19 8.3a2.1 2.1 0 0 0-3-3L5.2 16.1 4 20Z" />',
    idea: '<path d="M9 18h6M10 21h4M8.5 14.5a6 6 0 1 1 7 0c-.8.6-1.2 1.2-1.3 2h-4.4c-.1-.8-.5-1.4-1.3-2Z" />',
    attachment: '<path d="m21.4 11.1-8.9 8.8a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5" />',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
}
function badge(status) {
  const className = String(status).toLowerCase();
  return `<span class="badge ${esc(className)}">${esc(status)}</span>`;
}
function sortIdeas(list, mode) {
  const arr = [...list];
  if (mode === "newest") arr.sort((a, b) => b.date.localeCompare(a.date));
  else if (mode === "oldest") arr.sort((a, b) => a.date.localeCompare(b.date));
  else if (mode === "commented") arr.sort((a, b) => b.comments.length - a.comments.length);
  else arr.sort((a, b) => b.likes - a.likes);
  return arr;
}
function matches(i, q) {
  q = q.toLowerCase();
  return !q || [i.title, i.description, i.author, i.tags.join(" ")].join(" ").toLowerCase().includes(q);
}

/* ---------- setup selects ---------- */
function fillSelect(el, items, allLabel) {
  el.innerHTML = (allLabel ? `<option value="">${allLabel}</option>` : "") + items.map((c) => `<option>${c}</option>`).join("");
}
$$(".sort-select").forEach((s) => {
  s.innerHTML = SORTS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
  s.value = DEFAULT_SORT;
});
fillSelect($("#feed-category"), CATEGORIES, "All categories");
fillSelect($("#admin-category"), CATEGORIES, "All categories");
fillSelect($("#f-cat"), CATEGORIES);
function refreshTags() {
  const tags = [...new Set(ideas.flatMap((i) => i.tags))].sort();
  const cur = $("#feed-tag").value;
  fillSelect($("#feed-tag"), tags, "All tags");
  $("#feed-tag").value = cur;
}

/* ---------- views ---------- */
function show(view) {
  $$(".view").forEach((v) => v.classList.add("hidden"));
  $(`#${view}-view`).classList.remove("hidden");
  if (view === "student") renderStudent();
  if (view === "admin") renderAdmin();
}
function showPage(p) {
  $$(".page").forEach((x) => x.classList.add("hidden"));
  $(`#page-${p}`).classList.remove("hidden");
  $$(".nav-btn").forEach((b) => {
    const active = b.dataset.page === p;
    b.classList.toggle("active", active);
    if (active) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  if (p === "submit") $("#mine-feedback").classList.add("hidden");
  if (p === "notifs") notifications.forEach((n) => (n.read = true));
  renderStudent();
}
$("#share-idea").addEventListener("click", () => {
  resetForm();
  showPage("submit");
  $("#f-title").focus();
});

/* ---------- auth (visual only) ---------- */
let authMode = "login";
$$("[data-auth]").forEach((t) =>
  t.addEventListener("click", () => {
    authMode = t.dataset.auth;
    $$("[data-auth]").forEach((x) => x.classList.toggle("active", x === t));
    $("#reg-name").classList.toggle("hidden", authMode !== "register");
    $("#reg-name").required = authMode === "register";
    $("#auth-password").autocomplete = authMode === "login" ? "current-password" : "new-password";
    $("#auth-submit").textContent = authMode === "login" ? "Login" : "Create Account";
  })
);
$("#auth-form").addEventListener("submit", (e) => { e.preventDefault(); show("student"); });
$("#logout").addEventListener("click", () => show("auth"));
$$("[data-switch]").forEach((b) => b.addEventListener("click", () => show(b.dataset.switch)));
$$(".nav-btn").forEach((b) => b.addEventListener("click", () => showPage(b.dataset.page)));

/* ---------- theme ---------- */
if (localStorage.getItem("ideahub-theme") === "dark") document.body.classList.add("dark");
$$(".theme-toggle").forEach((b) =>
  b.addEventListener("click", () => {
    document.body.classList.toggle("dark");
    const isDark = document.body.classList.contains("dark");
    localStorage.setItem("ideahub-theme", isDark ? "dark" : "light");
    $$(".theme-toggle").forEach((button) => button.setAttribute("aria-pressed", String(isDark)));
  })
);
$$(".theme-toggle").forEach((button) => button.setAttribute("aria-pressed", String(document.body.classList.contains("dark"))));

/* ---------- student ---------- */
function card(i, mine) {
  const canEdit = mine && i.author === CURRENT_USER && i.status === "Pending";
  const categoryClass = String(i.category).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `<article class="card">
    <div class="card-head"><span class="cat cat-${esc(categoryClass)}">${esc(i.category)}</span>${badge(i.status)}</div>
    <h3>${esc(i.title)}</h3>
    <p>${esc(i.description)}</p>
    <div class="tags">${i.tags.map((t) => `<span>#${esc(t)}</span>`).join("")}</div>
    ${i.attachment ? `<p class="card-attachment">${icon("attachment")}<span>${esc(i.attachment)}</span></p>` : ""}
    <div class="meta">by <b>${esc(i.author)}</b> · ${formatDate(i.date)}</div>
    <div class="card-actions">
      <button class="like ${i.liked ? "on" : ""}" type="button" data-like="${i.id}" aria-label="${i.liked ? "Unlike" : "Like"} ${esc(i.title)}" aria-pressed="${i.liked}">${icon("heart")}<span>${i.likes}</span></button>
      <button type="button" data-view="${i.id}" aria-label="View ${i.comments.length} comments on ${esc(i.title)}">${icon("comment")}<span>${i.comments.length}</span></button>
      ${canEdit ? `<button class="edit" type="button" data-edit="${i.id}">${icon("edit")}<span>Edit</span></button>` : ""}
      ${mine && !canEdit ? `<span class="muted small">Editing locked</span>` : ""}
    </div>
  </article>`;
}
function renderStudent() {
  refreshTags();
  const q = $("#feed-search").value, c = $("#feed-category").value, t = $("#feed-tag").value;
  const list = sortIdeas(ideas.filter((i) => matches(i, q) && (!c || i.category === c) && (!t || i.tags.includes(t))), $("#feed-sort").value);
  $("#feed-list").innerHTML = list.map((i) => card(i, false)).join("") || `<div class="empty-state">${icon("idea")}<h3>No ideas found just yet</h3><p>Try another search or loosen your filters to discover more.</p></div>`;
  const mine = sortIdeas(ideas.filter((i) => i.author === CURRENT_USER), "newest");
  $("#mine-list").innerHTML = mine.map((i) => card(i, true)).join("") || `<div class="empty-state">${icon("idea")}<h3>Your first idea is waiting</h3><p>Share something that could make campus life better.</p><button class="btn primary" type="button" data-page="submit">Share an Idea</button></div>`;
  const unread = notifications.filter((n) => !n.read).length;
  $("#notif-count").textContent = unread || "";
  $("#notif-count").setAttribute("aria-label", `${unread} unread notifications`);
  $("#notif-list").innerHTML = notifications.slice().reverse().map((n) => `<li><span>${esc(n.text)}</span><small>${formatDate(n.date)}</small></li>`).join("") || "<li>No notifications yet.</li>";
}
["#feed-search", "#feed-category", "#feed-tag", "#feed-sort"].forEach((s) => $(s).addEventListener("input", renderStudent));
document.addEventListener("click", (e) => {
  const pageButton = e.target.closest("[data-page]:not(.nav-btn)");
  if (pageButton) showPage(pageButton.dataset.page);
});

document.addEventListener("click", (e) => {
  const like = e.target.closest("[data-like]");
  const view = e.target.closest("[data-view]");
  const edit = e.target.closest("[data-edit]");
  if (like) {
    const i = ideas.find((x) => x.id === Number(like.dataset.like));
    if (!i) return;
    i.liked = !i.liked; i.likes += i.liked ? 1 : -1;
    renderStudent();
    if (!$("#modal").classList.contains("hidden")) openIdea(i.id);
  }
  if (view) openIdea(Number(view.dataset.view));
  if (edit) startEdit(Number(edit.dataset.edit));
});

/* submit / edit */
$("#idea-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const id = +$("#edit-id").value;
  const data = {
    title: $("#f-title").value.trim(),
    description: $("#f-desc").value.trim(),
    category: $("#f-cat").value,
    tags: $("#f-tags").value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean),
  };
  const file = $("#f-file").files[0];
  if (id) {
    const i = ideas.find((x) => x.id === id);
    if (!i || i.author !== CURRENT_USER || i.status !== "Pending") return alert("Only your own pending ideas can be edited.");
    Object.assign(i, data);
    if (file) i.attachment = file.name;
  } else {
    ideas.push({ id: Date.now(), ...data, author: CURRENT_USER, status: "Pending", likes: 0, liked: false, date: new Date().toISOString().slice(0, 10), attachment: file ? file.name : null, comments: [] });
  }
  resetForm();
  showPage("mine");
  $("#mine-feedback").textContent = id
    ? "Your pending idea was updated in this demo."
    : "Your idea was submitted in this demo and is now pending review.";
  $("#mine-feedback").classList.remove("hidden");
});
function startEdit(id) {
  const i = ideas.find((x) => x.id === id);
  if (!i || i.author !== CURRENT_USER || i.status !== "Pending") return;
  $("#edit-id").value = id; $("#f-title").value = i.title; $("#f-desc").value = i.description;
  $("#f-cat").value = i.category; $("#f-tags").value = i.tags.join(", ");
  $("#form-title").textContent = "Edit Pending Idea";
  showPage("submit");
}
function resetForm() {
  $("#idea-form").reset(); $("#edit-id").value = ""; $("#form-title").textContent = "Submit a New Idea";
}
$("#cancel-edit").addEventListener("click", resetForm);

/* ---------- modal ---------- */
function openIdea(id, admin) {
  const i = ideas.find((x) => x.id === id);
  if (!i) return;
  const categoryClass = String(i.category).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  $("#modal-body").innerHTML = `
    <div class="card-head"><span class="cat cat-${esc(categoryClass)}">${esc(i.category)}</span>${badge(i.status)}</div>
    <h2>${esc(i.title)}</h2>
    <p>${esc(i.description)}</p>
    <div class="tags">${i.tags.map((t) => `<span>#${esc(t)}</span>`).join("")}</div>
    <p class="meta">by <b>${esc(i.author)}</b> · ${formatDate(i.date)} · ${i.likes} likes</p>
    <p><b>Attachment:</b> ${i.attachment ? `<span>${esc(i.attachment)}</span>` : "<span class='muted'>None</span>"}</p>
    ${admin ? `<div class="row">Change status:
      ${["Pending", "Accepted", "Rejected"].map((s) => `<button type="button" class="btn ${i.status === s ? "primary" : "ghost"}" data-setstatus="${s}">${s}</button>`).join("")}</div>` : `<button type="button" class="like ${i.liked ? "on" : ""}" data-like="${i.id}" aria-label="${i.liked ? "Unlike" : "Like"} ${esc(i.title)}" aria-pressed="${i.liked}">${icon("heart")}<span>${i.liked ? "Unlike" : "Like"}</span></button>`}
    <h3>Comments (${i.comments.length})</h3>
    <ul class="comments">${i.comments.map((c) => `<li><b>${esc(c.by)}:</b> ${esc(c.text)}</li>`).join("") || "<li class='muted'>No comments yet.</li>"}</ul>
    ${admin ? "" : `<form id="comment-form" class="row"><label class="sr-only" for="comment-text">Write a comment</label><input id="comment-text" placeholder="Write a comment…" required /><button class="btn primary">Post</button></form>`}`;
  $("#modal").classList.remove("hidden");
  $("#modal-close").focus();
  const cf = $("#comment-form");
  if (cf) cf.addEventListener("submit", (e) => {
    e.preventDefault();
    i.comments.push({ by: CURRENT_USER, text: $("#comment-text").value.trim() });
    renderStudent(); openIdea(id);
  });
  $$("[data-setstatus]").forEach((b) => b.addEventListener("click", () => { setStatus(i, b.dataset.setstatus); openIdea(id, true); }));
}
function closeModal() {
  $("#modal").classList.add("hidden");
}
$("#modal-close").addEventListener("click", closeModal);
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#modal").classList.contains("hidden")) closeModal(); });

/* ---------- admin ---------- */
function setStatus(i, s) {
  if (i.status === s) return;
  i.status = s;
  if (i.author === CURRENT_USER)
    notifications.push({ text: `Your idea “${i.title}” was marked ${s}.`, date: new Date().toISOString().slice(0, 10), read: false });
  renderAdmin();
}
function renderAdmin() {
  const count = (s) => ideas.filter((i) => i.status === s).length;
  $("#stats").innerHTML = [["Total Ideas", ideas.length, "total"], ["Pending", count("Pending"), "pending"], ["Accepted", count("Accepted"), "accepted"], ["Rejected", count("Rejected"), "rejected"]]
    .map(([l, n, c]) => `<div class="stat ${c}"><span>${l}</span><b>${n}</b></div>`).join("");
  const q = $("#admin-search").value, c = $("#admin-category").value, st = $("#admin-status").value;
  const list = sortIdeas(ideas.filter((i) => matches(i, q) && (!c || i.category === c) && (!st || i.status === st)), $("#admin-sort").value);
  $("#admin-table").innerHTML = list.map((i) => `<tr>
    <td><b>${esc(i.title)}</b></td><td>${esc(i.author)}</td><td>${esc(i.category)}</td>
    <td>${i.likes} likes</td><td>${i.comments.length} comments</td><td>${formatDate(i.date)}</td><td>${badge(i.status)}</td>
    <td class="row"><button class="btn ghost sm" data-admin-view="${i.id}">View</button>
      <select data-status-id="${i.id}">${["Pending", "Accepted", "Rejected"].map((s) => `<option ${s === i.status ? "selected" : ""}>${s}</option>`).join("")}</select></td>
  </tr>`).join("") || `<tr><td colspan="8" class="muted">No ideas match.</td></tr>`;
  $$("[data-admin-view]").forEach((b) => b.addEventListener("click", () => openIdea(+b.dataset.adminView, true)));
  $$("[data-status-id]").forEach((s) => s.addEventListener("change", () => setStatus(ideas.find((x) => x.id == s.dataset.statusId), s.value)));
}
["#admin-search", "#admin-category", "#admin-status", "#admin-sort"].forEach((s) => $(s).addEventListener("input", renderAdmin));
