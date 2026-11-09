import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const html = readFileSync(resolve(process.cwd(), "public/ideahub/index.html"), "utf8");
const appScript = readFileSync(resolve(process.cwd(), "public/ideahub/app.js"), "utf8");
const student = {
  user_id: 7,
  full_name: "Test Student",
  email: "student@example.test",
  role: "student",
};
const admin = { user_id: 1, full_name: "Test Admin", email: "admin@example.test", role: "admin" };

function idea(overrides: Record<string, unknown> = {}) {
  return {
    idea_id: 10,
    title: "Campus Garden",
    description: "A shared garden for students to grow vegetables together.",
    category: "Campus Life",
    tags: ["green"],
    attachment_path: null,
    status: "Pending",
    created_at: "2026-01-02T00:00:00",
    updated_at: "2026-01-02T00:00:00",
    like_count: 2,
    comment_count: 1,
    liked_by_current_user: false,
    student: { user_id: student.user_id, full_name: student.full_name, email: student.email },
    ...overrides,
  };
}

function response(data: unknown, status = 200, meta?: unknown, message = "Request failed.") {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({
      status: status < 400 ? "success" : "error",
      data,
      meta,
      message,
    }),
  };
}

function mountApp(fetchMock: ReturnType<typeof vi.fn>) {
  document.body.innerHTML = html.match(/<body>([\s\S]*)<\/body>/i)?.[1] ?? "";
  window.IDEAHUB_API_BASE = "http://localhost:5000/api";
  window.confirm = vi.fn(() => true);
  window.prompt = vi.fn(() => "Updated comment");
  const run = new Function(
    "window",
    "document",
    "fetch",
    "localStorage",
    "FormData",
    "URLSearchParams",
    appScript,
  );
  run(window, document, fetchMock, window.localStorage, window.FormData, window.URLSearchParams);
}

describe("IDEAHUB static frontend API integration", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("registers, submits and browses ideas, likes, comments, notifications, and logs out", async () => {
    let loggedIn = false;
    let createdIdea = idea();
    let liked = false;
    let read = false;
    let deleted = false;
    let comments = [
      {
        comment_id: 5,
        comment_text: "Good idea",
        created_at: "2026-01-02T00:00:00",
        author: { user_id: student.user_id, full_name: student.full_name },
      },
    ];
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
      const requestUrl = new URL(String(url));
      const path = requestUrl.pathname.replace("/api", "");
      calls.push({ url: String(url), init });
      if (path === "/auth/me") return response({}, 401);
      if (path === "/auth/register") return response({ user: student }, 201);
      if (path === "/auth/login") {
        loggedIn = true;
        return response({ user: student });
      }
      if (path === "/auth/logout") {
        loggedIn = false;
        return response({});
      }
      if (!loggedIn) return response({}, 401);
      if (path === "/ideas" && init.method === "POST") {
        createdIdea = idea({ title: "New Campus Garden" });
        return response({ idea: createdIdea }, 201);
      }
      if (path === "/ideas/10" && init.method === "PATCH") {
        createdIdea = idea({ title: "Updated Campus Garden" });
        return response({ idea: createdIdea });
      }
      if (path === "/ideas/10" && init.method === "DELETE") {
        deleted = true;
        return response({});
      }
      if (path === "/ideas/mine")
        return response(deleted ? [] : [createdIdea], 200, {
          pagination: { page: 1, per_page: 20, total: 1, total_pages: 1 },
        });
      if (path === "/ideas" && (!init.method || init.method === "GET")) {
        return response(
          [{ ...createdIdea, liked_by_current_user: liked, like_count: liked ? 3 : 2 }],
          200,
          { pagination: { page: 1, per_page: 20, total: 1, total_pages: 1 } },
        );
      }
      if (path === "/ideas/10" && (!init.method || init.method === "GET"))
        return response({ idea: createdIdea });
      if (path === "/ideas/10/comments" && (!init.method || init.method === "GET")) {
        return response({ comments, comment_count: comments.length });
      }
      if (path === "/ideas/10/comments" && init.method === "POST") {
        comments.push({
          comment_id: 6,
          comment_text: "A useful suggestion",
          created_at: "2026-01-03T00:00:00",
          author: { user_id: student.user_id, full_name: student.full_name },
        });
        return response({ comment: {} }, 201);
      }
      if (path === "/comments/5" && init.method === "PATCH") return response({ comment: {} });
      if (path === "/comments/5" && init.method === "DELETE") {
        comments = comments.filter((comment) => comment.comment_id !== 5);
        return response({});
      }
      if (path === "/ideas/10/like" && init.method === "POST") {
        liked = true;
        return response({ liked_by_current_user: true, like_count: 3 });
      }
      if (path === "/student/notifications") {
        return response({
          notifications: [
            {
              notification_id: 3,
              message: "Idea reviewed",
              created_at: "2026-01-02T00:00:00",
              is_read: read,
            },
          ],
          unread_count: read ? 0 : 1,
        });
      }
      if (path === "/student/notifications/3" && init.method === "PATCH") {
        read = JSON.parse(String(init.body)).is_read;
        return response({});
      }
      throw new Error(`Unexpected request: ${init.method} ${path}`);
    });
    mountApp(fetchMock);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/auth/me"),
        expect.anything(),
      ),
    );
    document.querySelector<HTMLButtonElement>('[data-auth="register"]')!.click();
    document.querySelector<HTMLInputElement>("#reg-name")!.value = student.full_name;
    document.querySelector<HTMLInputElement>("#auth-email")!.value = student.email;
    document.querySelector<HTMLInputElement>("#auth-password")!.value = "StrongPass123";
    document.querySelector<HTMLInputElement>("#auth-confirm")!.value = "StrongPass123";
    document
      .querySelector<HTMLFormElement>("#auth-form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await waitFor(() =>
      expect(document.querySelector("#student-view")!.classList.contains("hidden")).toBe(false),
    );

    document.querySelector<HTMLButtonElement>('[data-page="submit"]')!.click();
    document.querySelector<HTMLInputElement>("#f-title")!.value = "New Campus Garden";
    document.querySelector<HTMLTextAreaElement>("#f-desc")!.value =
      "A shared garden for students to grow vegetables.";
    document
      .querySelector<HTMLFormElement>("#idea-form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await waitFor(() =>
      expect(document.querySelector("#mine-list")!.textContent).toContain("New Campus Garden"),
    );
    expect(
      calls.some(
        ({ url, init }) =>
          url.endsWith("/ideas") && init.method === "POST" && init.body instanceof window.FormData,
      ),
    ).toBe(true);

    document.querySelector<HTMLButtonElement>('[data-page="feed"]')!.click();
    await waitFor(() =>
      expect(document.querySelector("#feed-list")!.textContent).toContain("New Campus Garden"),
    );
    document.querySelector<HTMLInputElement>("#feed-search")!.value = "garden";
    document
      .querySelector<HTMLInputElement>("#feed-search")!
      .dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector<HTMLSelectElement>("#feed-category")!.value = "Campus Life";
    document
      .querySelector<HTMLSelectElement>("#feed-category")!
      .dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector<HTMLSelectElement>("#feed-tag")!.value = "green";
    document
      .querySelector<HTMLSelectElement>("#feed-tag")!
      .dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector<HTMLSelectElement>("#feed-status")!.value = "Pending";
    document
      .querySelector<HTMLSelectElement>("#feed-status")!
      .dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector<HTMLSelectElement>("#feed-sort")!.value = "most_commented";
    document
      .querySelector<HTMLSelectElement>("#feed-sort")!
      .dispatchEvent(new Event("change", { bubbles: true }));
    await waitFor(() =>
      expect(
        calls.some(({ url }) => {
          const params = new URL(url).searchParams;
          return (
            params.get("q") === "garden" &&
            params.get("category") === "Campus Life" &&
            params.get("tag") === "green" &&
            params.get("status") === "Pending" &&
            params.get("sort") === "most_commented"
          );
        }),
      ).toBe(true),
    );
    document.querySelector<HTMLButtonElement>('[data-like="10"]')!.click();
    await waitFor(() =>
      expect(
        calls.some(({ url, init }) => url.endsWith("/ideas/10/like") && init.method === "POST"),
      ).toBe(true),
    );
    await waitFor(() =>
      expect(document.querySelector('[data-like="10"]')?.textContent).toContain("3"),
    );
    document.querySelector<HTMLButtonElement>('[data-view="10"]')!.click();
    expect(document.querySelector("#modal")!.classList.contains("hidden")).toBe(false);
    await waitFor(() =>
      expect(calls.some(({ url }) => url.endsWith("/ideas/10/comments"))).toBe(true),
    );
    await waitFor(() => expect(document.querySelector("#comment-form")).not.toBeNull());
    document.querySelector<HTMLInputElement>("#comment-text")!.value = "A useful suggestion";
    document
      .querySelector<HTMLFormElement>("#comment-form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await waitFor(() =>
      expect(
        calls.some(({ url, init }) => url.endsWith("/ideas/10/comments") && init.method === "POST"),
      ).toBe(true),
    );
    await waitFor(() => expect(document.querySelector('[data-edit-comment="5"]')).not.toBeNull());
    document.querySelector<HTMLButtonElement>('[data-edit-comment="5"]')!.click();
    await waitFor(() =>
      expect(
        calls.some(({ url, init }) => url.endsWith("/comments/5") && init.method === "PATCH"),
      ).toBe(true),
    );
    document.querySelector<HTMLButtonElement>('[data-delete-comment="5"]')!.click();
    await waitFor(() =>
      expect(
        calls.some(({ url, init }) => url.endsWith("/comments/5") && init.method === "DELETE"),
      ).toBe(true),
    );

    document.querySelector<HTMLButtonElement>('[data-page="notifs"]')!.click();
    await waitFor(() =>
      expect(document.querySelector("#notif-list")!.textContent).toContain("Idea reviewed"),
    );
    document.querySelector<HTMLButtonElement>('[data-read="3"]')!.click();
    await waitFor(() =>
      expect(
        calls.some(
          ({ url, init }) => url.endsWith("/student/notifications/3") && init.method === "PATCH",
        ),
      ).toBe(true),
    );
    await waitFor(() =>
      expect(document.querySelector('[data-read="3"]')?.textContent).toContain("Mark unread"),
    );
    document.querySelector<HTMLButtonElement>('[data-read="3"]')!.click();
    await waitFor(() =>
      expect(
        JSON.parse(
          String(
            calls.filter(({ url }) => url.endsWith("/student/notifications/3")).at(-1)?.init.body,
          ),
        ).is_read,
      ).toBe(false),
    );

    document.querySelector<HTMLButtonElement>("#modal-close")!.click();
    document.querySelector<HTMLButtonElement>('[data-page="mine"]')!.click();
    await waitFor(() => expect(document.querySelector('[data-edit="10"]')).not.toBeNull());
    document.querySelector<HTMLButtonElement>('[data-edit="10"]')!.click();
    document.querySelector<HTMLInputElement>("#f-title")!.value = "Updated Campus Garden";
    document
      .querySelector<HTMLFormElement>("#idea-form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await waitFor(() =>
      expect(
        calls.some(({ url, init }) => url.endsWith("/ideas/10") && init.method === "PATCH"),
      ).toBe(true),
    );
    await waitFor(() =>
      expect(document.querySelector("#mine-list")!.textContent).toContain("Updated Campus Garden"),
    );
    document.querySelector<HTMLButtonElement>('[data-delete-idea="10"]')!.click();
    await waitFor(() =>
      expect(
        calls.some(({ url, init }) => url.endsWith("/ideas/10") && init.method === "DELETE"),
      ).toBe(true),
    );
    document.querySelector<HTMLButtonElement>("#logout")!.click();
    await waitFor(() =>
      expect(document.querySelector("#auth-view")!.classList.contains("hidden")).toBe(false),
    );
    expect(calls.some(({ url }) => url.endsWith("/auth/logout"))).toBe(true);
    expect(calls.every(({ init }) => init.credentials === "include")).toBe(true);
  });

  it("loads admin statistics, filters submissions, and reviews a pending idea", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock = vi.fn(async (url, init: RequestInit = {}) => {
      const requestUrl = new URL(String(url));
      const path = requestUrl.pathname.replace("/api", "");
      calls.push({ url: String(url), init });
      if (path === "/auth/me") return response({}, 401);
      if (path === "/auth/login") return response({ user: admin });
      if (path === "/admin/dashboard") {
        return response({
          stats: {
            total_students: 3,
            total_ideas: 1,
            pending_ideas: 1,
            accepted_ideas: 0,
            rejected_ideas: 0,
            total_likes: 2,
            total_comments: 1,
          },
        });
      }
      if (path === "/admin/ideas" && (!init.method || init.method === "GET")) {
        return response(
          [idea({ student: { user_id: 7, full_name: "Test Student", email: student.email } })],
          200,
          { pagination: { page: 1, per_page: 20, total: 1, total_pages: 1 } },
        );
      }
      if (path === "/admin/ideas/10/status")
        return response({ idea: idea({ status: "Accepted" }) });
      throw new Error(`Unexpected request: ${init.method} ${path}`);
    });
    mountApp(fetchMock);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    document.querySelector<HTMLButtonElement>("#login-as-admin")!.click();
    document.querySelector<HTMLInputElement>("#admin-auth-email")!.value = admin.email;
    document.querySelector<HTMLInputElement>("#admin-auth-password")!.value = "StrongPass123";
    document
      .querySelector<HTMLFormElement>("#admin-auth-form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await waitFor(() =>
      expect(document.querySelector("#admin-table")!.textContent).toContain("Campus Garden"),
    );
    expect(document.querySelector("#stats")!.textContent).toContain("Total Comments");

    document.querySelector<HTMLSelectElement>('[data-status-id="10"]')!.value = "Accepted";
    document
      .querySelector<HTMLSelectElement>('[data-status-id="10"]')!
      .dispatchEvent(new Event("change", { bubbles: true }));
    await waitFor(() =>
      expect(
        calls.some(
          ({ url, init }) => url.endsWith("/admin/ideas/10/status") && init.method === "PATCH",
        ),
      ).toBe(true),
    );
    expect(document.querySelector("#admin-feedback")!.textContent).toContain("accepted");
    expect(calls.every(({ init }) => init.credentials === "include")).toBe(true);
  });

  it("switches between login forms and rejects a student in Admin Login", async () => {
    const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = new URL(url).pathname.replace("/api", "");
      if (path === "/auth/me") return response({}, 401);
      if (path === "/auth/login") return response({ user: student });
      if (path === "/auth/logout") return response({});
      throw new Error(`Unexpected request: ${init.method} ${path}`);
    });
    mountApp(fetchMock);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    document.querySelector<HTMLButtonElement>("#login-as-admin")!.click();
    expect(document.querySelector("#admin-auth-panel")!.classList.contains("is-active")).toBe(true);
    expect(document.querySelector("#admin-auth-panel")!.getAttribute("aria-hidden")).toBe("false");
    expect(document.querySelector("#student-auth-panel")!.hasAttribute("inert")).toBe(true);

    document.querySelector<HTMLInputElement>("#admin-auth-email")!.value = student.email;
    document.querySelector<HTMLInputElement>("#admin-auth-password")!.value = "StrongPass123";
    document
      .querySelector<HTMLFormElement>("#admin-auth-form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await waitFor(() =>
      expect(document.querySelector("#auth-feedback")!.textContent).toContain(
        "does not have administrator access",
      ),
    );
    expect(document.querySelector("#admin-view")!.classList.contains("hidden")).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/admin/"))).toBe(false);

    document.querySelector<HTMLButtonElement>("#back-to-student-login")!.click();
    expect(document.querySelector("#student-auth-panel")!.classList.contains("is-active")).toBe(
      true,
    );
    expect(document.querySelector("#student-auth-panel")!.getAttribute("aria-hidden")).toBe(
      "false",
    );
    expect(document.querySelector("#student-auth-heading")!.textContent).toBe("Student Login");
  });

  it("shows Flask credential errors without entering a dashboard", async () => {
    const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
      const path = new URL(url).pathname.replace("/api", "");
      if (path === "/auth/me") return response({}, 401);
      if (path === "/auth/login") return response({}, 401, undefined, "Invalid email or password.");
      throw new Error(`Unexpected request: ${init.method} ${path}`);
    });
    mountApp(fetchMock);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    document.querySelector<HTMLInputElement>("#auth-email")!.value = student.email;
    document.querySelector<HTMLInputElement>("#auth-password")!.value = "wrong-password";
    document
      .querySelector<HTMLFormElement>("#auth-form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await waitFor(() =>
      expect(document.querySelector("#auth-feedback")!.textContent).toBe(
        "Invalid email or password.",
      ),
    );
    expect(document.querySelector("#student-view")!.classList.contains("hidden")).toBe(true);
    expect(document.querySelector("#admin-view")!.classList.contains("hidden")).toBe(true);
  });

  it("returns to login when an authenticated API request reports an expired session", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const path = new URL(url).pathname.replace("/api", "");
      if (path === "/auth/me") return response({}, 401);
      if (path === "/auth/login") return response({ user: student });
      if (path === "/ideas" || path === "/student/notifications") return response({}, 401);
      throw new Error(`Unexpected request: ${path}`);
    });
    mountApp(fetchMock);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    document.querySelector<HTMLInputElement>("#auth-email")!.value = student.email;
    document.querySelector<HTMLInputElement>("#auth-password")!.value = "StrongPass123";
    document
      .querySelector<HTMLFormElement>("#auth-form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

    await waitFor(() =>
      expect(document.querySelector("#auth-feedback")!.textContent).toContain(
        "session has expired",
      ),
    );
    expect(document.querySelector("#auth-view")!.classList.contains("hidden")).toBe(false);
  });
});
