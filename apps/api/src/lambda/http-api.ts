import type { Hono } from "hono";

/** The parts of an API Gateway HTTP API (payload format 2.0) event this adapter reads. */
export type HttpApiEvent = {
  rawPath: string;
  rawQueryString?: string;
  headers?: Record<string, string | undefined>;
  cookies?: string[];
  body?: string;
  isBase64Encoded?: boolean;
  requestContext: { http: { method: string }; domainName?: string };
};

export type HttpApiResult = {
  statusCode: number;
  headers: Record<string, string>;
  cookies?: string[];
  body: string;
  isBase64Encoded: boolean;
};

const TEXT_TYPE =
  /^(text\/|application\/(json|javascript|xml|x-www-form-urlencoded))|\+(json|xml)\b/;

/** Turns an HTTP API event into a standard Request. */
function toRequest(event: HttpApiEvent): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(event.headers ?? {})) {
    if (value !== undefined) headers.set(name, value);
  }
  if (event.cookies?.length) headers.set("cookie", event.cookies.join("; "));

  const host = headers.get("host") ?? event.requestContext.domainName ?? "localhost";
  const query = event.rawQueryString ? `?${event.rawQueryString}` : "";
  const method = event.requestContext.http.method;
  const hasBody = event.body !== undefined && method !== "GET" && method !== "HEAD";
  const body = hasBody
    ? event.isBase64Encoded
      ? Buffer.from(event.body as string, "base64")
      : (event.body as string)
    : undefined;
  return new Request(`https://${host}${event.rawPath}${query}`, { method, headers, body });
}

/** Turns a standard Response into an HTTP API result. */
async function toResult(res: Response): Promise<HttpApiResult> {
  const headers: Record<string, string> = {};
  res.headers.forEach((value, name) => {
    if (name !== "set-cookie") headers[name] = value;
  });
  const cookies = res.headers.getSetCookie();
  const text = TEXT_TYPE.test(res.headers.get("content-type") ?? "");
  const bytes = Buffer.from(await res.arrayBuffer());
  return {
    statusCode: res.status,
    headers,
    ...(cookies.length > 0 && { cookies }),
    body: text ? bytes.toString("utf8") : bytes.toString("base64"),
    isBase64Encoded: !text,
  };
}

/** A Lambda handler that serves a Hono app behind an API Gateway HTTP API. */
export const handleHttpApi =
  (app: Hono) =>
  async (event: HttpApiEvent): Promise<HttpApiResult> =>
    toResult(await app.fetch(toRequest(event)));
