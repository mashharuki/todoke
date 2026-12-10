import {
  type ApiError,
  BN254_FR,
  REGISTRY_DEPTH,
  toHexField,
  ZONES,
  zoneCodeOf,
} from "@todoke/shared";
import { Hono } from "hono";
import { z } from "zod";
import { readJson } from "../http";
import type { EligibilityGate } from "./eligibility";

const registerSchema = z.strictObject({
  /** The household's public commitment, `H(DOM_COMMIT, secret)`, as a 0x hex field element. */
  commitment: z
    .string()
    .regex(/^0x[0-9a-fA-F]{1,64}$/)
    // zod still runs this when the regex failed, so it must not throw on malformed input.
    .refine(
      (v) => /^0x[0-9a-fA-F]{1,64}$/.test(v) && BigInt(v) < BN254_FR,
      "must be below the field modulus",
    ),
  zoneId: z.enum(Object.keys(ZONES) as [keyof typeof ZONES, ...(keyof typeof ZONES)[]]),
});

const error = (code: string, message: string): ApiError => ({ error: { code, message } });

export function registryRoutes(gate: EligibilityGate | undefined): Hono {
  const routes = new Hono();
  const disabled = () =>
    error("eligibility_disabled", "Household eligibility proofs are not enabled on this server");

  // Public: a household downloads every leaf and builds its own Merkle path locally, so the
  // server never learns which leaf is asking.
  routes.get("/registry", async (c) => {
    if (!gate) return c.json(disabled(), 503);
    return c.json({
      depth: REGISTRY_DEPTH,
      root: toHexField(await gate.registry.root()),
      leaves: gate.registry.leafList.map(toHexField),
    });
  });

  // Registrar action (write): protected by the admin credential like every POST.
  routes.post("/registry", async (c) => {
    if (!gate) return c.json(disabled(), 503);
    const body = await readJson(c, registerSchema);
    if (!body.ok) return body.response;
    const input = body.data;

    const added = await gate.registry.add(BigInt(input.commitment), zoneCodeOf(input.zoneId));
    if (!added) {
      return c.json(
        error("registry_conflict", "Already registered for this zone, or the registry is full"),
        409,
      );
    }
    return c.json(
      {
        index: added.index,
        leaf: toHexField(added.leaf),
        root: toHexField(await gate.registry.root()),
      },
      201,
    );
  });

  return routes;
}
