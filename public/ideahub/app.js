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
function badge(status) {
  return `<span class="badge ${status.toLowerCase()}">${status}</span>`;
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
  $$(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.page === p));
  if (p === "notifs") notifications.forEach((n) => (n.read = true));
  renderStudent();
}

/* ---------- auth (visual only) ---------- */
let authMode = "login";
$$("[data-auth]").forEach((t) =>
  t.addEventListener("click", () => {
    authMode = t.dataset.auth;
    $$("[data-auth]").forEach((x) => x.classList.toggle("active", x === t));
    $("#reg-name").classList.toggle("hidden", authMode !== "register");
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
    localStorage.setItem("ideahub-theme", document.body.classList.contains("dark") ? "dark" : "light");
  })
);

/* ---------- student ---------- */
function card(i, mine) {
  const canEdit = mine && i.author === CURRENT_USER && i.status === "Pending";
  return `<article class="card">
    <div class="card-head"><span class="cat">${esc(i.category)}</span>${badge(i.status)}</div>
    <h3>${esc(i.title)}</h3>
    <p>${esc(i.description)}</p>
    <div class="tags">${i.tags.map((t) => `<span>#${esc(t)}</span>`).join("")}</div>
    <div class="meta">by <b>${esc(i.author)}</b> · ${i.date}</div>
    <div class="card-actions">
      <button class="like ${i.liked ? "on" : ""}" data-like="${i.id}">${i.liked ? "♥" : "♡"} ${i.likes}</button>
      <button data-view="${i.id}">💬 ${i.comments.length}</button>
      ${canEdit ? `<button class="edit" data-edit="${i.id}">✎ Edit</button>` : ""}
      ${mine && !canEdit ? `<span class="muted small">Editing locked</span>` : ""}
    </div>
  </article>`;
}
function renderStudent() {
  refreshTags();
  const q = $("#feed-search").value, c = $("#feed-category").value, t = $("#feed-tag").value;
  const list = sortIdeas(ideas.filter((i) => matches(i, q) && (!c || i.category === c) && (!t || i.tags.includes(t))), $("#feed-sort").value);
  $("#feed-list").innerHTML = list.map((i) => card(i, false)).join("") || `<p class="muted">No ideas match.</p>`;
  const mine = sortIdeas(ideas.filter((i) => i.author === CURRENT_USER), "newest");
  $("#mine-list").innerHTML = mine.map((i) => card(i, true)).join("") || `<p class="muted">You haven't submitted ideas yet.</p>`;
  const unread = notifications.filter((n) => !n.read).length;
  $("#notif-count").textContent = unread || "";
  $("#notif-list").innerHTML = notifications.slice().reverse().map((n) => `<li><span>${esc(n.text)}</span><small>${n.date}</small></li>`).join("") || "<li>No notifications.</li>";
}
["#feed-search", "#feed-category", "#feed-tag", "#feed-sort"].forEach((s) => $(s).addEventListener("input", renderStudent));

document.addEventListener("click", (e) => {
  const like = e.target.closest("[data-like]");
  const view = e.target.closest("[data-view]");
  const edit = e.target.closest("[data-edit]");
  if (like) {
    const i = ideas.find((x) => x.id == like.dataset.like);
    i.liked = !i.liked; i.likes += i.liked ? 1 : -1;
    renderStudent();
    if (!$("#modal").classList.contains("hidden")) openIdea(i.id);
  }
  if (view) openIdea(+view.dataset.view);
  if (edit) startEdit(+edit.dataset.edit);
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
    if (i.status !== "Pending") return alert("Only Pending ideas can be edited.");
    Object.assign(i, data);
    if (file) i.attachment = file.name;
  } else {
    ideas.push({ id: Date.now(), ...data, author: CURRENT_USER, status: "Pending", likes: 0, liked: false, date: new Date().toISOString().slice(0, 10), attachment: file ? file.name : null, comments: [] });
  }
  resetForm();
  showPage("mine");
});
function startEdit(id) {
  const i = ideas.find((x) => x.id === id);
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
  $("#modal-body").innerHTML = `
    <div class="card-head"><span class="cat">${esc(i.category)}</span>${badge(i.status)}</div>
    <h2>${esc(i.title)}</h2>
    <p>${esc(i.description)}</p>
    <div class="tags">${i.tags.map((t) => `<span>#${esc(t)}</span>`).join("")}</div>
    <p class="meta">by <b>${esc(i.author)}</b> · ${i.date} · ♥ ${i.likes} likes</p>
    <p><b>Attachment:</b> ${i.attachment ? `📎 ${esc(i.attachment)}` : "<span class='muted'>None</span>"}</p>
    ${admin ? `<div class="row">Change status:
      ${["Pending", "Accepted", "Rejected"].map((s) => `<button class="btn ${i.status === s ? "primary" : "ghost"}" data-setstatus="${s}">${s}</button>`).join("")}</div>` : `<button class="like ${i.liked ? "on" : ""}" data-like="${i.id}">${i.liked ? "♥ Unlike" : "♡ Like"}</button>`}
    <h3>Comments (${i.comments.length})</h3>
    <ul class="comments">${i.comments.map((c) => `<li><b>${esc(c.by)}:</b> ${esc(c.text)}</li>`).join("") || "<li class='muted'>No comments yet.</li>"}</ul>
    ${admin ? "" : `<form id="comment-form" class="row"><input id="comment-text" placeholder="Write a comment…" required /><button class="btn primary">Post</button></form>`}`;
  $("#modal").classList.remove("hidden");
  const cf = $("#comment-form");
  if (cf) cf.addEventListener("submit", (e) => {
    e.preventDefault();
    i.comments.push({ by: CURRENT_USER, text: $("#comment-text").value.trim() });
    renderStudent(); openIdea(id);
  });
  $$("[data-setstatus]").forEach((b) => b.addEventListener("click", () => { setStatus(i, b.dataset.setstatus); openIdea(id, true); }));
}
$("#modal-close").addEventListener("click", () => $("#modal").classList.add("hidden"));
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") $("#modal").classList.add("hidden"); });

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
    <td>♥ ${i.likes}</td><td>💬 ${i.comments.length}</td><td>${i.date}</td><td>${badge(i.status)}</td>
    <td class="row"><button class="btn ghost sm" data-admin-view="${i.id}">View</button>
      <select data-status-id="${i.id}">${["Pending", "Accepted", "Rejected"].map((s) => `<option ${s === i.status ? "selected" : ""}>${s}</option>`).join("")}</select></td>
  </tr>`).join("") || `<tr><td colspan="8" class="muted">No ideas match.</td></tr>`;
  $$("[data-admin-view]").forEach((b) => b.addEventListener("click", () => openIdea(+b.dataset.adminView, true)));
  $$("[data-status-id]").forEach((s) => s.addEventListener("change", () => setStatus(ideas.find((x) => x.id == s.dataset.statusId), s.value)));
}
["#admin-search", "#admin-category", "#admin-status", "#admin-sort"].forEach((s) => $(s).addEventListener("input", renderAdmin));
