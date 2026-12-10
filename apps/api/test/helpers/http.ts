import type { Hono } from "hono";

/** `post(path, body)`: a JSON POST against an in-process app. */
export const jsonPoster = (app: Hono) => (path: string, body: unknown) =>
  app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
