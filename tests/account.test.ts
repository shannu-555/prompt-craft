import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashUsageValue } from "@/lib/usage";

const mockGetUser = vi.fn();
const mockDeleteAccountData = vi.fn();

vi.mock("@/lib/db/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: mockGetUser,
    },
  }),
}));

vi.mock("@/lib/db/delete-account", async () => {
  const actual = await vi.importActual<typeof import("@/lib/db/delete-account")>(
    "@/lib/db/delete-account"
  );
  return {
    ...actual,
    deleteAccountData: (
      ...args: Parameters<typeof actual.deleteAccountData>
    ) => mockDeleteAccountData(...args),
  };
});

import { DELETE } from "@/app/api/account/route";
import {
  AccountDeletionError,
  type DeleteAccountAdminClient,
} from "@/lib/db/delete-account";

interface InMemoryStore {
  usage: Array<{ usage_key: string; kind: string }>;
  events: Array<{ id: string; user_id: string | null }>;
  profiles: Array<{ id: string }>;
  templates: Array<{ id: string; user_id: string }>;
  authUsers: Set<string>;
}

function createFakeAdminClient(
  store: InMemoryStore,
  options: { failStep?: "usage" | "events" | "auth" } = {}
): { client: DeleteAccountAdminClient; callOrder: string[] } {
  const callOrder: string[] = [];

  const client: DeleteAccountAdminClient = {
    from: (table: string) => ({
      delete: () => ({
        in: async (column: string, values: string[]) => {
          callOrder.push(`from(${table}).in(${column})`);
          if (table === "usage" && options.failStep === "usage") {
            return { error: { message: "simulated usage delete failure" } };
          }
          if (table === "usage" && column === "usage_key") {
            const toDelete = new Set(values);
            store.usage = store.usage.filter(
              (row) => !toDelete.has(row.usage_key)
            );
          }
          return { error: null };
        },
        eq: async (column: string, value: string) => {
          callOrder.push(`from(${table}).eq(${column})`);
          if (table === "events" && options.failStep === "events") {
            return { error: { message: "simulated events delete failure" } };
          }
          if (table === "events" && column === "user_id") {
            store.events = store.events.filter((row) => row.user_id !== value);
          }
          return { error: null };
        },
      }),
    }),
    auth: {
      admin: {
        deleteUser: async (id: string) => {
          callOrder.push("auth.admin.deleteUser");
          if (options.failStep === "auth") {
            return { error: { message: "simulated auth delete failure" } };
          }
          store.authUsers.delete(id);
          // Simulate ON DELETE CASCADE on profiles and templates.
          store.profiles = store.profiles.filter((row) => row.id !== id);
          store.templates = store.templates.filter((row) => row.user_id !== id);
          return { error: null };
        },
      },
    },
  };

  return { client, callOrder };
}

function makeDeleteRequest(
  body: unknown,
  cookies: Record<string, string> = {}
): NextRequest {
  const cookieHeader = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  return new NextRequest("http://localhost:3000/api/account", {
    method: "DELETE",
    headers: {
      "content-type": "application/json",
      host: "localhost:3000",
      origin: "http://localhost:3000",
      ...(cookieHeader ? { cookie: cookieHeader } : {}),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("Account deletion workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.USAGE_HASH_SECRET = "test-usage-secret";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deletes usage, events, and auth user (cascading profile and templates) with nothing remaining", async () => {
    const actual = await vi.importActual<
      typeof import("@/lib/db/delete-account")
    >("@/lib/db/delete-account");

    const targetUserId = "11111111-1111-4111-8111-111111111111";
    const otherUserId = "22222222-2222-4222-8222-222222222222";
    const secret = "test-usage-secret";
    const targetUsageKey = hashUsageValue("u", targetUserId, secret);
    const targetFeedbackKey = `fb:${targetUsageKey}`;
    const otherUsageKey = hashUsageValue("u", otherUserId, secret);

    const store: InMemoryStore = {
      usage: [
        { usage_key: targetUsageKey, kind: "generate" },
        { usage_key: targetFeedbackKey, kind: "feedback" },
        { usage_key: otherUsageKey, kind: "generate" },
      ],
      events: [
        { id: "evt-1", user_id: targetUserId },
        { id: "evt-2", user_id: targetUserId },
        { id: "evt-3", user_id: otherUserId },
        { id: "evt-4", user_id: null },
      ],
      profiles: [{ id: targetUserId }, { id: otherUserId }],
      templates: [
        { id: "tpl-1", user_id: targetUserId },
        { id: "tpl-2", user_id: otherUserId },
      ],
      authUsers: new Set([targetUserId, otherUserId]),
    };

    const { client, callOrder } = createFakeAdminClient(store);

    await actual.deleteAccountData({
      userId: targetUserId,
      usageSecret: secret,
      adminClient: client,
    });

    // Safe order: usage -> events -> auth user last.
    expect(callOrder).toEqual([
      "from(usage).in(usage_key)",
      "from(events).eq(user_id)",
      "auth.admin.deleteUser",
    ]);

    // Nothing referencing the deleted user remains anywhere.
    expect(
      store.usage.some(
        (r) => r.usage_key === targetUsageKey || r.usage_key === targetFeedbackKey
      )
    ).toBe(false);
    expect(store.events.some((r) => r.user_id === targetUserId)).toBe(false);
    expect(store.profiles.some((r) => r.id === targetUserId)).toBe(false);
    expect(store.templates.some((r) => r.user_id === targetUserId)).toBe(false);
    expect(store.authUsers.has(targetUserId)).toBe(false);

    // Other users' data and anonymous guest events remain untouched.
    expect(store.usage.some((r) => r.usage_key === otherUsageKey)).toBe(true);
    expect(store.events.some((r) => r.user_id === otherUserId)).toBe(true);
    expect(store.events.some((r) => r.id === "evt-4")).toBe(true);
    expect(store.profiles.some((r) => r.id === otherUserId)).toBe(true);
    expect(store.templates.some((r) => r.user_id === otherUserId)).toBe(true);
    expect(store.authUsers.has(otherUserId)).toBe(true);
  });

  it("handles a mid-flow failure safely and remains retryable without leaving the user stranded", async () => {
    const actual = await vi.importActual<
      typeof import("@/lib/db/delete-account")
    >("@/lib/db/delete-account");

    const targetUserId = "33333333-3333-4333-8333-333333333333";
    const secret = "test-usage-secret";
    const targetUsageKey = hashUsageValue("u", targetUserId, secret);

    const store: InMemoryStore = {
      usage: [{ usage_key: targetUsageKey, kind: "generate" }],
      events: [{ id: "evt-1", user_id: targetUserId }],
      profiles: [{ id: targetUserId }],
      templates: [{ id: "tpl-1", user_id: targetUserId }],
      authUsers: new Set([targetUserId]),
    };

    const failing = createFakeAdminClient(store, { failStep: "events" });

    await expect(
      actual.deleteAccountData({
        userId: targetUserId,
        usageSecret: secret,
        adminClient: failing.client,
      })
    ).rejects.toMatchObject({
      name: "AccountDeletionError",
      step: "events",
    });

    // Auth user, profile, and templates were NOT touched yet so the user can retry.
    expect(store.authUsers.has(targetUserId)).toBe(true);
    expect(store.profiles).toHaveLength(1);
    expect(store.templates).toHaveLength(1);

    // Retry when events store recovers -> finishes cleanly.
    const recovering = createFakeAdminClient(store);
    await actual.deleteAccountData({
      userId: targetUserId,
      usageSecret: secret,
      adminClient: recovering.client,
    });

    expect(store.authUsers.has(targetUserId)).toBe(false);
    expect(store.events).toHaveLength(0);
    expect(store.profiles).toHaveLength(0);
    expect(store.templates).toHaveLength(0);
  });
});

describe("DELETE /api/account", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("refuses requests with no valid session (401)", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const req = makeDeleteRequest({ confirmation: "DELETE" });
    const res = await DELETE(req);
    const json = (await res.json()) as { error?: string };

    expect(res.status).toBe(401);
    expect(json.error).toMatch(/sign in/i);
    expect(mockDeleteAccountData).not.toHaveBeenCalled();
  });

  it("requires explicit DELETE confirmation (400)", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-123", email: "secret@example.com" } },
      error: null,
    });

    const req = makeDeleteRequest({ confirmation: "delete" });
    const res = await DELETE(req);

    expect(res.status).toBe(400);
    expect(mockDeleteAccountData).not.toHaveBeenCalled();
  });

  it("deletes account, clears session and guest cookies, and never logs user emails", async () => {
    const email = "private.student@example.edu";
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-123", email } },
      error: null,
    });
    mockDeleteAccountData.mockResolvedValue(undefined);

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const req = makeDeleteRequest(
      { confirmation: "DELETE" },
      {
        "sb-demo-auth-token": "secret-token",
        pc_gid: "guest-cookie-id",
      }
    );
    const res = await DELETE(req);
    const json = (await res.json()) as { deleted?: boolean };

    expect(res.status).toBe(200);
    expect(json.deleted).toBe(true);
    expect(mockDeleteAccountData).toHaveBeenCalledWith({ userId: "user-123" });

    const setCookieHeader = res.headers.get("set-cookie") ?? "";
    expect(setCookieHeader).toContain("sb-demo-auth-token=;");
    expect(setCookieHeader).toContain("pc_gid=;");
    expect(setCookieHeader).toContain("Max-Age=0");

    const allLogs = [
      ...infoSpy.mock.calls.flat(),
      ...errorSpy.mock.calls.flat(),
    ].join(" ");
    expect(allLogs).not.toContain(email);
    expect(allLogs).not.toContain("secret-token");
  });

  it("returns 500 without clearing auth cookies if a middle step fails", async () => {
    const email = "private.student@example.edu";
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-123", email } },
      error: null,
    });
    mockDeleteAccountData.mockRejectedValue(
      new AccountDeletionError(
        "events",
        "Could not remove activity records. Your account was not deleted—please try again."
      )
    );

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const req = makeDeleteRequest(
      { confirmation: "DELETE" },
      { "sb-demo-auth-token": "secret-token" }
    );
    const res = await DELETE(req);
    const json = (await res.json()) as { error?: string; step?: string };

    expect(res.status).toBe(500);
    expect(json.step).toBe("events");
    expect(json.error).toMatch(/try again/i);
    expect(res.headers.get("set-cookie")).toBeNull();

    const allLogs = errorSpy.mock.calls.flat().join(" ");
    expect(allLogs).not.toContain(email);
  });
});
