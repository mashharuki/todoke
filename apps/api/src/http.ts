import type { ApiError } from "@todoke/shared";
import type { Context } from "hono";
import type { z } from "zod";
import { describeIssue } from "./runs/schema";

const fail = (code: string, message: string): ApiError => ({ error: { code, message } });

/**
 * Reads a JSON body and validates it. On failure `response` is the 400 to return as is.
 * Validation never throws: malformed input is a 400, not a 500.
 */
export async function readJson<S extends z.ZodType>(
  c: Context,
  schema: S,
): Promise<{ ok: true; data: z.infer<S> } | { ok: false; response: Response }> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return { ok: false, response: c.json(fail("invalid_json", "Request body must be JSON"), 400) };
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = describeIssue(parsed.error as z.ZodError);
    return { ok: false, response: c.json(fail("invalid_request", issue), 400) };
  }
  return { ok: true, data: parsed.data };
}
