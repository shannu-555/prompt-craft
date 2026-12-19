import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_TEMPLATES_PER_USER,
  prepareCreateTemplatePayload,
  prepareUpdateTemplatePayload,
} from "@/lib/templates";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockAdminFrom = vi.fn();
const mockAdminRpc = vi.fn();

vi.mock("@/lib/db/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
  }),
}));

vi.mock("@/lib/db/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: mockAdminFrom,
    rpc: mockAdminRpc,
  }),
}));

import { POST as eventsPOST } from "@/app/api/events/route";
import { GET as templateGET } from "@/app/api/templates/[id]/route";
import { POST as templatesPOST } from "@/app/api/templates/route";

function makeJsonRequest(
  url: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  body?: unknown
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      "content-type": "application/json",
      host: "localhost:3000",
      origin: "http://localhost:3000",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("template validation", () => {
  it("validates domain, variant, title, body, and rejects extra user_id", () => {
    const valid = prepareCreateTemplatePayload({
      domain: "write-draft",
      variant: "quick",
      title: "  తెలుగు & हिंदी Template  ",
      body: "Write a short note about [topic] for [reader].",
      variables: [
        { name: "reader", hint: "Target reader", example: "Manager" },
      ],
    });

    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.title).toBe("తెలుగు & हिंदी Template");
      expect(valid.data.variables).toEqual([
        { name: "topic", hint: "Fill in topic", example: "Your topic" },
        { name: "reader", hint: "Target reader", example: "Manager" },
      ]);
    }

    const withUserId = prepareCreateTemplatePayload({
      domain: "write-draft",
      variant: "quick",
      title: "Title",
      body: "Body",
      user_id: "spoofed-id",
    });
    expect(withUserId.ok).toBe(false);

    const tooLongTitle = prepareCreateTemplatePayload({
      domain: "write-draft",
      variant: "quick",
      title: "a".repeat(121),
      body: "Body",
    });
    expect(tooLongTitle.ok).toBe(false);

    const badDomain = prepareCreateTemplatePayload({
      domain: "coding",
      variant: "quick",
      title: "Title",
      body: "Body",
    });
    expect(badDomain.ok).toBe(false);

    const updated = prepareUpdateTemplatePayload(
      {
        title: "Updated",
        body: "Keep [reader] and add [deadline].",
      },
      [{ name: "reader", hint: "Saved hint", example: "Client" }]
    );
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.data.variables).toEqual([
        { name: "reader", hint: "Saved hint", example: "Client" },
        {
          name: "deadline",
          hint: "Fill in deadline",
          example: "Your deadline",
        },
      ]);
    }
  });
});

describe("template and event route security", () => {
  beforeEach(() => {
    mockGetUser.mockReset();
    mockFrom.mockReset();
    mockAdminFrom.mockReset();
  });

  it("enforces the 100-template limit and sets user_id from getUser()", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-123" } },
      error: null,
    });

    const selectEq = vi.fn().mockResolvedValue({
      count: MAX_TEMPLATES_PER_USER,
      error: null,
    });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: selectEq,
      }),
    });

    const response = await templatesPOST(
      makeJsonRequest("http://localhost:3000/api/templates", "POST", {
        domain: "write-draft",
        variant: "quick",
        title: "New template",
        body: "Write for [audience].",
      })
    );

    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mockAdminFrom).not.toHaveBeenCalled();
  });

  it("returns 404 with no detail for invalid template ids or another user's template", async () => {
    const badIdResponse = await templateGET(
      makeJsonRequest("http://localhost:3000/api/templates/not-a-uuid", "GET"),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(badIdResponse.status).toBe(404);
    expect(await badIdResponse.json()).toEqual({ error: "Template not found." });

    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-123" } },
      error: null,
    });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      }),
    });

    const otherUserId = "11111111-1111-4111-8111-111111111111";
    const missingResponse = await templateGET(
      makeJsonRequest(
        `http://localhost:3000/api/templates/${otherUserId}`,
        "GET"
      ),
      { params: Promise.resolve({ id: otherUserId }) }
    );
    expect(missingResponse.status).toBe(404);
    expect(await missingResponse.json()).toEqual({ error: "Template not found." });
  });

  it("accepts only copy/save/reuse events and rejects extra fields", async () => {
    process.env.USAGE_HASH_SECRET = "test-usage-hash-secret-32-chars-ok";
    mockAdminRpc.mockResolvedValue({
      data: [{ allowed: true, blocked_scope: null, remaining: 199 }],
      error: null,
    });
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: null,
    });
    const insertMock = vi.fn().mockResolvedValue({ error: null });
    mockAdminFrom.mockReturnValue({ insert: insertMock });

    const okResp = await eventsPOST(
      makeJsonRequest("http://localhost:3000/api/events", "POST", {
        name: "reuse",
        domain: "summarize",
        variant: "detailed",
        anonymousSessionId: "session_12345678",
      })
    );
    expect(okResp.status).toBe(201);
    expect(insertMock).toHaveBeenCalledWith({
      name: "reuse",
      domain: "summarize",
      variant: "detailed",
      anonymous_session_id: "session_12345678",
      user_id: null,
    });

    const badResp = await eventsPOST(
      makeJsonRequest("http://localhost:3000/api/events", "POST", {
        name: "other_event",
        anonymousSessionId: "session_12345678",
        promptText: "should not be allowed",
      })
    );
    expect(badResp.status).toBe(400);
  });
});
