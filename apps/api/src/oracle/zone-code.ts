import { ZONES, type ZoneId } from "@todoke/shared";

/** XRPL non-standard currency code: 20 bytes = 40 hex chars. */
const CODE_BYTES = 20;

/** ASCII zone ID → 20-byte currency code (hex, upper case, zero padded on the right). */
export function zoneToCurrencyCode(zoneId: ZoneId): string {
  const hex = Buffer.from(zoneId, "ascii").toString("hex").toUpperCase();
  if (hex.length > CODE_BYTES * 2) throw new RangeError(`zone id too long: ${zoneId}`);
  return hex.padEnd(CODE_BYTES * 2, "0");
}

/** Inverse of {@link zoneToCurrencyCode}. Returns undefined for codes that are not a known zone. */
export function currencyCodeToZone(code: string): ZoneId | undefined {
  const upper = code.toUpperCase();
  return (Object.keys(ZONES) as ZoneId[]).find((z) => zoneToCurrencyCode(z) === upper);
}
