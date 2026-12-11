import {
  type ApiError,
  BN254_FR,
  REGISTRY_DEPTH,
  toHexField,
  ZONES,
  zoneCodeOf,
} from "@todoke/shared";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { readJson } from "../http";
import { type EligibilityGate, registerHousehold, syncRegistry } from "./eligibility";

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

export type RegistryAccess = {
  /** True for a request that carries the operator's credential. */
  isOperator: (c: Context) => boolean;
  /** Households that may register themselves (demo). 0 = only the operator. */
  demoSelfRegistration: number;
};

export function registryRoutes(gate: EligibilityGate | undefined, access: RegistryAccess): Hono {
  const routes = new Hono();
  const disabled = () =>
    error("eligibility_disabled", "Household eligibility proofs are not enabled on this server");

  // Public: a household downloads every leaf and builds its own Merkle path locally, so the
  // server never learns which leaf is asking.
  routes.get("/registry", async (c) => {
    if (!gate) return c.json(disabled(), 503);
    await syncRegistry(gate);
    return c.json({
      depth: REGISTRY_DEPTH,
      root: toHexField(await gate.registry.root()),
      leaves: gate.registry.leafList.map(toHexField),
    });
  });

  // Registrar action: the registry is what a proof is checked against, so adding to it needs the
  // operator's credential. The demo may open a few places to synthetic households (explicit limit).
  routes.post("/registry", async (c) => {
    if (!gate) return c.json(disabled(), 503);
    if (!access.isOperator(c)) {
      await syncRegistry(gate);
      if (gate.registry.size >= access.demoSelfRegistration) {
        return c.json(
          error("operator_required", "Only the registrar can add households to the registry"),
          401,
        );
      }
    }
    const body = await readJson(c, registerSchema);
    if (!body.ok) return body.response;
    const input = body.data;

    const added = await registerHousehold(gate, BigInt(input.commitment), zoneCodeOf(input.zoneId));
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
