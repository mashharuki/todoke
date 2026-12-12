import type { KeyObject } from "node:crypto";
import type { ApiError } from "@todoke/shared";
import { Hono } from "hono";
import { z } from "zod";
import { readSignedTicket } from "../ticket/ticket";
import { type ApplePassConfig, buildApplePass } from "./apple-pass";

const error = (code: string, message: string): ApiError => ({ error: { code, message } });

const tokenSchema = z.strictObject({ token: z.string().min(1).max(4000) });

/**
 * Wallet passes. `POST /passes/apple` takes a signed pass token (JSON, or a plain HTML form so
 * the browser itself navigates to the response, which is what makes iOS offer "Add to Wallet")
 * and answers with the signed `.pkpass`. The token is checked first: only a genuine, unexpired
 * pass of this issuer becomes a Wallet pass.
 */
export function walletRoutes(
  apple: ApplePassConfig | undefined,
  publicKey: KeyObject,
  nowSeconds: () => number = () => Math.floor(Date.now() / 1000),
): Hono {
  const routes = new Hono();

  routes.get("/wallet", (c) => c.json({ apple: apple !== undefined }));

  routes.post("/passes/apple", async (c) => {
    if (!apple) {
      return c.json(
        error("wallet_not_configured", "Apple Wallet is not set up on this server"),
        501,
      );
    }
    const contentType = c.req.header("Content-Type") ?? "";
    let raw: unknown;
    try {
      raw = contentType.includes("application/json") ? await c.req.json() : await c.req.parseBody();
    } catch {
      return c.json(error("invalid_request", "Request body could not be read"), 400);
    }
    const parsed = tokenSchema.safeParse(raw);
    if (!parsed.success) return c.json(error("invalid_request", "token is required"), 400);

    const read = readSignedTicket(parsed.data.token, publicKey);
    if (!read.ok) return c.json(error("invalid_token", `Pass refused: ${read.reason}`), 400);
    if (nowSeconds() >= read.payload.expiresAt) {
      return c.json(error("expired", "This pass has expired"), 409);
    }

    const pkpass = buildApplePass(read.payload, parsed.data.token, apple);
    return c.body(new Uint8Array(pkpass), 200, {
      "Content-Type": "application/vnd.apple.pkpass",
      "Content-Disposition": 'inline; filename="todoke-pass.pkpass"',
      "Cache-Control": "no-store",
    });
  });

  return routes;
}
