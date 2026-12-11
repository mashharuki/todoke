import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from "node:crypto";

export type TicketKeys = { privateKey: KeyObject; publicKey: KeyObject; persistent: boolean };

/**
 * Loads the Ed25519 signing key from `TICKET_SIGNING_KEY` (base64 of PKCS8 DER).
 * Without it, an ephemeral key is generated: tickets stop verifying after a restart,
 * so shops cannot verify them offline for long. Never logs the private key.
 */
export function loadTicketKeys(encoded: string | undefined): TicketKeys {
  if (!encoded) {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    return { privateKey, publicKey, persistent: false };
  }
  const privateKey = createPrivateKey({
    key: Buffer.from(encoded, "base64"),
    format: "der",
    type: "pkcs8",
  });
  if (privateKey.asymmetricKeyType !== "ed25519") {
    throw new Error("TICKET_SIGNING_KEY must be an Ed25519 key");
  }
  return { privateKey, publicKey: createPublicKey(privateKey), persistent: true };
}

/** PKCS8 DER prefix of an Ed25519 private key; the 32-byte seed follows. */
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

/**
 * Derives the signing key from a high-entropy random string (SHA-256 of it is the Ed25519 seed),
 * so the key can come from a store that generates random strings. The same input always gives
 * the same key. Use a long random value: the key is only as strong as that input.
 */
export function loadTicketKeysFromSecret(secret: string): TicketKeys {
  if (secret.length < 32) throw new Error("TICKET_SIGNING_SECRET must be at least 32 characters");
  const seed = createHash("sha256").update(secret, "utf8").digest();
  const privateKey = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, seed]),
    format: "der",
    type: "pkcs8",
  });
  return { privateKey, publicKey: createPublicKey(privateKey), persistent: true };
}

/** Public key as base64 of SPKI DER (what a shop's register stores). */
export function exportPublicKey(publicKey: KeyObject): string {
  return publicKey.export({ format: "der", type: "spki" }).toString("base64");
}
