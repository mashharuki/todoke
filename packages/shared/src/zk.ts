import { ZONES, type ZoneId } from "./index";

/** Order of the proof's public inputs: the circuit's `pub` parameters, then its `pub` return value. */
export const ELIGIBILITY_PUBLIC_INPUTS = [
  "registry_root",
  "zone_code",
  "scope",
  "context",
  "nullifier",
] as const;

/** Depth of the household registry (Merkle tree): up to 2^8 = 256 households. */
export const REGISTRY_DEPTH = 8;

/** Order of the BN254 scalar field: every circuit `Field` is a number below it. */
export const BN254_FR =
  21888242871839275222246405745257275088548364400416034343698204186575808495617n;

/** A field element as the 32-byte `0x…` hex string bb.js and Noir use for public inputs. */
export const toHexField = (value: bigint): string => `0x${value.toString(16).padStart(64, "0")}`;

/** A field element as 32 big-endian bytes (what Barretenberg's hash API takes). */
export const fieldToBytes = (value: bigint): Uint8Array => {
  const out = new Uint8Array(32);
  let rest = value;
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(rest & 0xffn);
    rest >>= 8n;
  }
  return out;
};

export const fieldFromBytes = (bytes: Uint8Array): bigint =>
  bytes.reduce((acc, byte) => (acc << 8n) | BigInt(byte), 0n);

/** The zone's N03 code as the circuit's `zone_code`. */
export const zoneCodeOf = (zoneId: ZoneId): bigint => BigInt(ZONES[zoneId]);

/** SHA-256 of a text, reduced into the field. Works in browsers and Node (WebCrypto). */
async function fieldFromText(text: string): Promise<bigint> {
  // This package is compiled without the DOM or Node typings, so name what it uses.
  const runtime = globalThis as unknown as {
    crypto: { subtle: { digest(alg: string, data: Uint8Array): Promise<ArrayBuffer> } };
    TextEncoder: new () => { encode(text: string): Uint8Array };
  };
  const bytes = new runtime.TextEncoder().encode(text);
  const digest = new Uint8Array(await runtime.crypto.subtle.digest("SHA-256", bytes));
  let value = 0n;
  for (const byte of digest) value = (value << 8n) | BigInt(byte);
  return value % BN254_FR;
}

/** The circuit's `scope` for a run: one nullifier per household per run. */
export const scopeFor = (runId: string): Promise<bigint> =>
  fieldFromText(JSON.stringify(["todoke/scope/v1", runId]));

/** The circuit's `context`: binds a proof to one issuance request (run, zone, shop). */
export const contextFor = (request: {
  runId: string;
  zoneId: string;
  shop: string;
}): Promise<bigint> =>
  fieldFromText(JSON.stringify(["todoke/context/v1", request.runId, request.zoneId, request.shop]));
