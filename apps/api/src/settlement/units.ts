import { SETTLEMENT_UNIT } from "@todoke/shared";

/** Upper bound that keeps a single request from creating an absurd number of Escrows. */
const MAX_UNITS = 1000;

/**
 * Number of settlement units in a decimal amount, or undefined when the amount is not a positive
 * whole multiple of the unit (each unit is backed by one Escrow that settles as a whole).
 */
export function toUnits(amount: string): number | undefined {
  if (!/^\d+(\.0+)?$/.test(amount)) return undefined;
  const value = Number(amount);
  if (!Number.isSafeInteger(value) || value <= 0 || value % SETTLEMENT_UNIT !== 0) return undefined;
  const units = value / SETTLEMENT_UNIT;
  return units <= MAX_UNITS ? units : undefined;
}
