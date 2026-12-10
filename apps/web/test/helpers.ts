export { NOW, payload, SHOP } from "./payload";

/** In-memory stand-in for localStorage/sessionStorage in the Node test environment. */
export function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

const b64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

/** Same token format as the API: base64url(JSON) + "." + base64url(Ed25519 signature). */
export async function signToken(p: unknown, signer: CryptoKey): Promise<string> {
  const body = b64url(new TextEncoder().encode(JSON.stringify(p)));
  const sig = new Uint8Array(
    await crypto.subtle.sign("Ed25519", signer, new TextEncoder().encode(body)),
  );
  return `${body}.${b64url(sig)}`;
}

/** A throwaway test key pair; the public half is exported as base64 SPKI like the API does. */
export async function newKeys() {
  const pair = (await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
  return { signer: pair.privateKey, publicKeySpki: btoa(String.fromCharCode(...spki)) };
}

/** A fetch that records every request (url and JSON body) and answers with `response`. */
export function recordingFetch(response: unknown) {
  const seen: { url: string; body?: unknown }[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    seen.push({ url, body: init?.body ? JSON.parse(init.body as string) : undefined });
    return Response.json(response);
  }) as typeof fetch;
  return { seen, fetchFn };
}
