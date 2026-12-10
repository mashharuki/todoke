/** Amounts are kept as integers of 10^-6 units, so balances never go through floating point. */
const SCALE = 6;
const UNIT = 10n ** BigInt(SCALE);

/** Parses a positive-or-zero decimal string with at most 6 decimal places. */
export function toMicro(amount: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,6}))?$/.exec(amount);
  if (!m) throw new RangeError(`invalid amount: ${amount}`);
  const [, whole = "0", fraction = ""] = m;
  return BigInt(whole) * UNIT + BigInt(fraction.padEnd(SCALE, "0"));
}

/** Formats micro units as a decimal string without trailing zeros ("10", "2.5"). */
export function fromMicro(micro: bigint): string {
  const whole = micro / UNIT;
  const fraction = (micro % UNIT).toString().padStart(SCALE, "0").replace(/0+$/, "");
  return fraction === "" ? whole.toString() : `${whole}.${fraction}`;
}
