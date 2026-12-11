export const apiBase = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8787";

/** The latest observation the operator confirmed on this device: the household screen uses it. */
export const RUN_STORAGE_KEY = "todoke.lastRunId";

/** The shop address this device uses (saved so the register and the pass screen agree). */
export const SHOP_STORAGE_KEY = "todoke.shopAddress";
