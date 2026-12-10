import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const preflight = (app: ReturnType<typeof createApp>, origin: string) =>
  app.request("/api/demo/runs", {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type,idempotency-key",
    },
  });

describe("CORS", () => {
  it("allows the local web app by default, including the headers the client sends", async () => {
    const res = await preflight(createApp(), "http://localhost:5173");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:5173");
    expect(res.headers.get("Access-Control-Allow-Headers")).toContain("Idempotency-Key");
  });

  it("does not grant other origins", async () => {
    const res = await preflight(createApp(), "https://evil.example");
    expect(res.headers.get("Access-Control-Allow-Origin")).not.toBe("https://evil.example");
    expect(res.headers.get("Access-Control-Allow-Origin")).not.toBe("*");
  });

  it("allows configured origins", async () => {
    const app = createApp({ corsOrigins: ["https://todoke.example"] });
    const res = await preflight(app, "https://todoke.example");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://todoke.example");
  });
});
