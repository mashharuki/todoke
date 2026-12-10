const KEY = "todoke.householdSecret";

/**
 * The household's secret: 31 random bytes (always below the field modulus), created on first use
 * and kept on this device only (localStorage). It is a circuit input and is never sent anywhere.
 * Losing it means losing the registration; there is no recovery in this version.
 */
export function getHouseholdSecret(
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
): bigint {
  const saved = storage.getItem(KEY);
  if (saved && /^[0-9a-f]{1,62}$/.test(saved)) return BigInt(`0x${saved}`);
  const bytes = crypto.getRandomValues(new Uint8Array(31));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  storage.setItem(KEY, hex);
  return BigInt(`0x${hex}`);
}
