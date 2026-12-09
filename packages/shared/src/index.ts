/** Response of `GET /health`. Mirrors packages/openapi/openapi.yaml. */
export type HealthResponse = {
  status: "ok";
  service: string;
};

/** Zone IDs mapped to MLIT N03 administrative codes (versioned table, 2024-01-01). */
export const ZONES = {
  "NOTO-SUZU": 17205,
  "NOTO-WAJIMA": 17204,
  "ISH-KANAZAWA": 17201,
} as const;

export type ZoneId = keyof typeof ZONES;

export * from "./oracle";
export * from "./rlusd";
