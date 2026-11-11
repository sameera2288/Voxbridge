import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const page = resolve(process.cwd(), "public/ideahub");
const html = readFileSync(resolve(page, "index.html"), "utf8");
const dataScript = readFileSync(resolve(page, "data.js"), "utf8");
const appScript = readFileSync(resolve(page, "app.js"), "utf8");

function mountApp() {
  document.body.innerHTML = html.match(/<body>([\s\S]*)<\/body>/i)?.[1] ?? "";
  window.confirm = vi.fn(() => true);
  window.prompt = vi.fn(() => "An updated comment");
  window.alert = vi.fn();
  window.requestAnimationFrame = (callback) => window.setTimeout(callback, 0);
  new Function("window", dataScript)(window);
  new Function(
    "window",
    "document",
    "localStorage",
    "FormData",
    "URLSearchParams",
    appScript,
  )(window, document, window.localStorage, window.FormData, window.URLSearchParams);
}

function submit(element: HTMLFormElement) {
  element.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
}

function loginStudent() {
  (document.querySelector("#auth-email") as HTMLInputElement).value = "student@gmail.com";
  (document.querySelector("#auth-password") as HTMLInputElement).value = "student123";
  submit(document.querySelector("#auth-form") as HTMLFormElement);
}

function loginAdmin() {
  (document.querySelector("#login-as-admin") as HTMLButtonElement).click();
  (document.querySelector("#admin-auth-email") as HTMLInputElement).value = "admin@gmail.com";
  (document.querySelector("#admin-auth-password") as HTMLInputElement).value = "admin123";
  submit(document.querySelector("#admin-auth-form") as HTMLFormElement);
}

describe("IDEAHUB browser demo", () => {
  beforeEach(() => {
    localStorage.clear();
    mountApp();
  });

  it("supports student ideas, comments, likes, editing, deletion, and notifications", () => {
    loginStudent();
    expect(document.querySelector("#student-view")?.classList.contains("hidden")).toBe(false);
    expect(document.querySelector("#feed-list")?.textContent).toContain("Campus Garden Network");

    (document.querySelector('[data-like="1"]') as HTMLButtonElement).click();
    expect(document.querySelector('[data-like="1"]')?.textContent).toContain("19");
    (document.querySelector('[data-like="1"]') as HTMLButtonElement).click();
    expect(document.querySelector('[data-like="1"]')?.textContent).toContain("18");
    (document.querySelector('[data-view="1"]') as HTMLButtonElement).click();
    (document.querySelector("#comment-text") as HTMLInputElement).value = "A useful addition";
    submit(document.querySelector("#comment-form") as HTMLFormElement);
    expect(document.querySelector("#modal-body")?.textContent).toContain("A useful addition");
    (document.querySelector("[data-edit-comment]") as HTMLButtonElement).click();
    expect(document.querySelector("#modal-body")?.textContent).toContain("An updated comment");
    (document.querySelector("[data-delete-comment]") as HTMLButtonElement).click();
    expect(document.querySelector("#modal-body")?.textContent).toContain("No comments yet");

    (document.querySelector("#modal-close") as HTMLButtonElement).click();
    (document.querySelector('[data-page="submit"]') as HTMLButtonElement).click();
    (document.querySelector("#f-title") as HTMLInputElement).value = "Student Demo Idea";
    (document.querySelector("#f-desc") as HTMLTextAreaElement).value = "A new idea submitted in the browser demo.";
    (document.querySelector("#f-cat") as HTMLSelectElement).value = "Technology";
    (document.querySelector("#f-tags") as HTMLInputElement).value = "demo, campus";
    submit(document.querySelector("#idea-form") as HTMLFormElement);
    expect(document.querySelector("#mine-list")?.textContent).toContain("Student Demo Idea");
    expect(document.querySelector("#mine-feedback")?.textContent).toContain("submitted for review");

    (document.querySelector('[data-edit]') as HTMLButtonElement).click();
    (document.querySelector("#f-title") as HTMLInputElement).value = "Updated Student Idea";
    submit(document.querySelector("#idea-form") as HTMLFormElement);
    expect(document.querySelector("#mine-list")?.textContent).toContain("Updated Student Idea");

    (document.querySelector('[data-delete-idea]') as HTMLButtonElement).click();
    expect(document.querySelector("#mine-list")?.textContent).not.toContain("Updated Student Idea");

    (document.querySelector('[data-page="notifs"]') as HTMLButtonElement).click();
    const notification = document.querySelector("[data-read]") as HTMLButtonElement;
    notification.click();
    expect(document.querySelector("[data-read]")?.textContent).toContain("Mark unread");
  });

  it("registers browser-side student accounts and rejects incorrect credentials", () => {
    (document.querySelector('[data-auth="register"]') as HTMLButtonElement).click();
    (document.querySelector("#reg-name") as HTMLInputElement).value = "New Demo Student";
    (document.querySelector("#auth-email") as HTMLInputElement).value = "new.student@example.test";
    (document.querySelector("#auth-password") as HTMLInputElement).value = "student456";
    (document.querySelector("#auth-confirm") as HTMLInputElement).value = "student456";
    submit(document.querySelector("#auth-form") as HTMLFormElement);
    expect(document.querySelector("#student-view")?.classList.contains("hidden")).toBe(false);

    logout();
    (document.querySelector("#auth-email") as HTMLInputElement).value = "student@gmail.com";
    (document.querySelector("#auth-password") as HTMLInputElement).value = "wrong-password";
    submit(document.querySelector("#auth-form") as HTMLFormElement);
    expect(document.querySelector("#auth-feedback")?.textContent).toContain("Invalid student");
    expect(document.querySelector("#student-view")?.classList.contains("hidden")).toBe(true);
  });

  it("filters and paginates ideas and sorts by most liked by default", async () => {
    loginStudent();
    expect(document.querySelector("#feed-list article h3")?.textContent).toBe("Campus Garden Network");
    expect(document.querySelector("#feed-pagination")?.textContent).toContain("Page 1 of 2");
    (document.querySelector("#feed-pagination [data-page-number='2']") as HTMLButtonElement).click();
    expect(document.querySelector("#feed-pagination")?.textContent).toContain("Page 2 of 2");

    const category = document.querySelector("#feed-category") as HTMLSelectElement;
    category.value = "Sustainability";
    category.dispatchEvent(new Event("change"));
    const tag = document.querySelector("#feed-tag") as HTMLSelectElement;
    tag.value = "green";
    tag.dispatchEvent(new Event("change"));
    const status = document.querySelector("#feed-status") as HTMLSelectElement;
    status.value = "Accepted";
    status.dispatchEvent(new Event("change"));
    expect(document.querySelector("#feed-list")?.textContent).toContain("Campus Garden Network");
    expect(document.querySelector("#feed-list")?.textContent).not.toContain("Late-Night Study Shuttle");

    const search = document.querySelector("#feed-search") as HTMLInputElement;
    search.value = "Refill Station";
    search.dispatchEvent(new Event("input"));
    await new Promise((resolveTimer) => setTimeout(resolveTimer, 250));
    expect(document.querySelector("#feed-list")?.textContent).toContain("Refill Station Map");
    expect(document.querySelector("#feed-list")?.textContent).not.toContain("Campus Garden Network");
  });

  it("opens admin dashboard, updates status and reflects it on the student dashboard", async () => {
    loginAdmin();
    expect(document.querySelector("#admin-view")?.classList.contains("hidden")).toBe(false);
    expect(document.querySelector("#stats")?.textContent).toContain("Total Ideas");
    expect(document.querySelector("#admin-table")?.textContent).toContain("Jordan Lee");
    expect(document.querySelector("#admin-notification-list")?.textContent).toContain("dashboard");

    (document.querySelector('[data-admin-view="2"]') as HTMLButtonElement).click();
    expect(document.querySelector("#modal-body")?.textContent).toContain("student@gmail.com");
    expect(document.querySelector("#modal-body")?.textContent).toContain("Computer Science");
    expect(document.querySelector("#modal-body")?.textContent).toContain("Comments (1)");
    (document.querySelector("#modal-close") as HTMLButtonElement).click();

    const search = document.querySelector("#admin-search") as HTMLInputElement;
    search.value = "Late-Night Study Shuttle";
    search.dispatchEvent(new Event("input"));

    await new Promise((resolveTimer) => setTimeout(resolveTimer, 250));
    const filteredReview = document.querySelector('[data-status-id="2"]') as HTMLSelectElement;
    filteredReview.value = "Accepted";
    filteredReview.dispatchEvent(new Event("change"));
    expect(document.querySelector("#admin-feedback")?.textContent).toContain("accepted");
    expect(document.querySelector("#stats")?.textContent).toContain("Accepted");

    (document.querySelector("#admin-logout") as HTMLButtonElement).click();
    loginStudent();
    const updatedIdea = document.querySelector('[data-view="2"]')?.closest(".card");
    expect(updatedIdea?.textContent).toContain("Accepted");
    (document.querySelector('[data-page="notifs"]') as HTMLButtonElement).click();
    expect(document.querySelector("#notif-list")?.textContent).toContain("was accepted");
  });

  it("keeps the admin dashboard inaccessible to student credentials", () => {
    (document.querySelector("#login-as-admin") as HTMLButtonElement).click();
    (document.querySelector("#admin-auth-email") as HTMLInputElement).value = "student@gmail.com";
    (document.querySelector("#admin-auth-password") as HTMLInputElement).value = "student123";
    submit(document.querySelector("#admin-auth-form") as HTMLFormElement);
    expect(document.querySelector("#auth-feedback")?.textContent).toContain("Invalid admin");
    expect(document.querySelector("#admin-view")?.classList.contains("hidden")).toBe(true);
  });
});

function logout() {
  (document.querySelector("#logout") as HTMLButtonElement).click();
}
