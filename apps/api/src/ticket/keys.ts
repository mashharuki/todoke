import {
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

/** Public key as base64 of SPKI DER (what a shop's register stores). */
export function exportPublicKey(publicKey: KeyObject): string {
  return publicKey.export({ format: "der", type: "spki" }).toString("base64");
}
