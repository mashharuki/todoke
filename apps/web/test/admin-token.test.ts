import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authHeaders, getAdminToken, setAdminToken } from "../src/admin-token";
import { startRun } from "../src/api-client";
import { memoryStorage } from "./helpers";

describe("admin credential", () => {
  beforeEach(() => vi.stubGlobal("sessionStorage", memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it("sends nothing until one is entered, then sends it as a Bearer header", () => {
    expect(authHeaders()).toEqual({});
    setAdminToken("entered-by-operator");
    expect(getAdminToken()).toBe("entered-by-operator");
    expect(authHeaders()).toEqual({ Authorization: "Bearer entered-by-operator" });
  });

  it("forgets it when cleared", () => {
    setAdminToken("x");
    setAdminToken("");
    expect(authHeaders()).toEqual({});
  });

  it("is attached to write requests by the API client", async () => {
    setAdminToken("entered-by-operator");
    let sent: Record<string, string> = {};
    const fetchFn = (async (_url: string, init?: RequestInit) => {
      sent = init?.headers as Record<string, string>;
      return Response.json({ runId: "r" }, { status: 202 });
    }) as typeof fetch;
    await startRun("http://api", "noto-full-v1", fetchFn);
    expect(sent.Authorization).toBe("Bearer entered-by-operator");
  });

  it("turns 401 and 429 into readable errors", async () => {
    const respond = (status: number) =>
      (async () => new Response("Unauthorized", { status })) as typeof fetch;
    await expect(startRun("http://api", "noto-full-v1", respond(401))).rejects.toMatchObject({
      code: "unauthorized",
      status: 401,
    });
    await expect(startRun("http://api", "noto-full-v1", respond(429))).rejects.toMatchObject({
      code: "rate_limited",
      status: 429,
    });
  });
});
