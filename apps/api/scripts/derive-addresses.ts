/**
 * Derives the XRPL addresses of the seeds configured in the environment. Offline: no network access.
 * Prints the variable name and the PUBLIC address only. Seeds are never printed.
 *
 * Usage (from repo root):
 *   pnpm --filter @todoke/api derive:addresses                 # every XRPL_*_SEED
 *   pnpm --filter @todoke/api derive:addresses MY_SEED_VAR ... # explicit variable names
 */
import { ECDSA, Wallet } from "xrpl";

const argNames = process.argv.slice(2);
const names =
  argNames.length > 0 ? argNames : Object.keys(process.env).filter((k) => /^XRPL_.*SEED$/.test(k));

if (names.length === 0) {
  console.error("No seed variables found. Pass variable names as arguments or use XRPL_*_SEED.");
  process.exit(1);
}

for (const name of names) {
  const seed = process.env[name];
  if (!seed) {
    console.log(`${name}: NOT SET`);
    continue;
  }
  try {
    const wallet = Wallet.fromSeed(seed, {
      algorithm: seed.startsWith("sEd") ? ECDSA.ed25519 : ECDSA.secp256k1,
    });
    console.log(`${name}: ${wallet.classicAddress}`);
  } catch {
    // Never echo the value or the library's message: it may quote the seed.
    console.log(`${name}: INVALID SEED`);
  }
}
