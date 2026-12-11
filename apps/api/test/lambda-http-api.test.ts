import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { type HttpApiEvent, handleHttpApi } from "../src/lambda/http-api";
import { loadTicketKeysFromSecret } from "../src/ticket/keys";

const event = (overrides: Partial<HttpApiEvent> & { method?: string } = {}): HttpApiEvent => ({
  rawPath: "/echo",
  headers: { host: "api.example.com", "content-type": "application/json" },
  requestContext: { http: { method: overrides.method ?? "GET" }, domainName: "api.example.com" },
  ...overrides,
});

const app = new Hono()
  .get("/echo", (c) => c.json({ q: c.req.query("a"), host: c.req.header("host") }))
  .post("/echo", async (c) =>
    c.json({ got: await c.req.json(), key: c.req.header("idempotency-key") }, 201),
  )
  .get("/text", (c) => c.text("hello"))
  .get("/binary", (c) => c.body(new Uint8Array([1, 2, 3]), 200, { "content-type": "image/png" }))
  .get("/cookie", (c) => {
    c.header("set-cookie", "a=1", { append: true });
    c.header("set-cookie", "b=2", { append: true });
    return c.text("ok");
  });
const handler = handleHttpApi(app);

describe("API Gateway HTTP API adapter", () => {
  it("passes the path, query string and headers to the app", async () => {
    const res = await handler(event({ rawQueryString: "a=1&b=2" }));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ q: "1", host: "api.example.com" });
    expect(res.isBase64Encoded).toBe(false);
    expect(res.headers["content-type"]).toContain("application/json");
  });

  it("passes a JSON body, plain or base64, and the status code back", async () => {
    const plain = await handler(
      event({
        method: "POST",
        body: JSON.stringify({ n: 1 }),
        headers: { host: "h", "content-type": "application/json", "idempotency-key": "k1" },
      }),
    );
    expect(plain.statusCode).toBe(201);
    expect(JSON.parse(plain.body)).toEqual({ got: { n: 1 }, key: "k1" });

    const encoded = await handler(
      event({
        method: "POST",
        body: Buffer.from(JSON.stringify({ n: 2 })).toString("base64"),
        isBase64Encoded: true,
      }),
    );
    expect(JSON.parse(encoded.body)).toMatchObject({ got: { n: 2 } });
  });

  it("returns text as text and anything else as base64", async () => {
    expect((await handler(event({ rawPath: "/text" }))).body).toBe("hello");
    const bin = await handler(event({ rawPath: "/binary" }));
    expect(bin.isBase64Encoded).toBe(true);
    expect(Buffer.from(bin.body, "base64")).toEqual(Buffer.from([1, 2, 3]));
  });

  it("returns every Set-Cookie separately", async () => {
    const res = await handler(event({ rawPath: "/cookie" }));
    expect(res.cookies).toEqual(["a=1", "b=2"]);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("answers an unknown path with the app's 404, and tolerates missing headers", async () => {
    const res = await handler({
      rawPath: "/nope",
      requestContext: { http: { method: "GET" }, domainName: "x.example" },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe("loadTicketKeysFromSecret", () => {
  const secret = "a-long-random-value-from-a-secret-store-0123456789";

  it("gives the same key for the same secret and another key for another", () => {
    const a = loadTicketKeysFromSecret(secret);
    const b = loadTicketKeysFromSecret(secret);
    const c = loadTicketKeysFromSecret(`${secret}x`);
    const spki = (k: typeof a) =>
      k.publicKey.export({ format: "der", type: "spki" }).toString("hex");
    expect(spki(a)).toBe(spki(b));
    expect(spki(a)).not.toBe(spki(c));
    expect(a.persistent).toBe(true);
    expect(a.privateKey.asymmetricKeyType).toBe("ed25519");
  });

  it("refuses a short secret", () => {
    expect(() => loadTicketKeysFromSecret("short")).toThrow(/at least 32/);
  });
});
