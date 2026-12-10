const STORAGE_KEY = "todoke.ticketPublicKey";

type KeyStorage = Pick<Storage, "getItem" | "setItem">;

/**
 * Returns the issuer's public key (base64 SPKI). Online, it is fetched and saved on the device;
 * offline, the saved copy is used, so the register can keep verifying passes without a network.
 * Returns undefined only when the key was never fetched and the network is unavailable.
 */
export async function loadPublicKey(
  apiBase: string,
  storage: KeyStorage = localStorage,
  fetchFn: typeof fetch = fetch,
): Promise<{ publicKey: string; source: "network" | "cache" } | undefined> {
  try {
    const res = await fetchFn(`${apiBase}/api/demo/ticket-key`);
    if (res.ok) {
      const body = (await res.json()) as { algorithm?: unknown; publicKey?: unknown };
      if (body.algorithm === "ed25519" && typeof body.publicKey === "string" && body.publicKey) {
        storage.setItem(STORAGE_KEY, body.publicKey);
        return { publicKey: body.publicKey, source: "network" };
      }
    }
  } catch {
    // Offline: fall through to the saved key.
  }
  const cached = storage.getItem(STORAGE_KEY);
  return cached ? { publicKey: cached, source: "cache" } : undefined;
}
