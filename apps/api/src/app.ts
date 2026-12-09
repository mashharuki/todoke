import type { HealthResponse } from "@todoke/shared";
import { Hono } from "hono";

export const app = new Hono();

app.get("/health", (c) => {
  const body: HealthResponse = { status: "ok", service: "todoke-api" };
  return c.json(body);
});
