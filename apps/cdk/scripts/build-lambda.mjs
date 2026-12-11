// Builds the Lambda bundle in apps/cdk/dist/lambda:
//   api.mjs, worker.mjs   the two handlers (esbuild; every dependency inside, except bb.js)
//   node_modules/         @aztec-foundation/bb.js and what it needs (it loads its WASM by path)
//   crs/                  Barretenberg's reference string (needed even to verify a proof)
//   eligibility.json      the compiled circuit
// Measured on Lambda (arm64, 1769 MB): cold start about 3 s, one proof check about 0.6 s.

import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const apiDir = join(root, "apps/api");
const out = join(root, "apps/cdk/dist/lambda");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// 1. The handlers. bb.js stays outside the bundle: it finds its WASM file next to its own code.
await build({
  absWorkingDir: apiDir,
  entryPoints: { api: "src/lambda/api.ts", worker: "src/lambda/worker.ts" },
  outdir: out,
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  external: ["@aztec-foundation/bb.js"],
  // Some bundled CommonJS packages call require(); give them one.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: "info",
});

// 2. bb.js and its dependencies, without the native binaries (WASM is used).
const copied = new Set();
function copyPackage(name, fromDir) {
  // Packages may not export their package.json: look in the node_modules folders instead.
  const searched = createRequire(join(fromDir, "package.json")).resolve.paths(name) ?? [];
  const found = searched
    .map((base) => join(base, name))
    .find((d) => existsSync(join(d, "package.json")));
  if (!found) throw new Error(`cannot find ${name} from ${fromDir}`);
  const dir = realpathSync(found);
  const pkgJson = join(dir, "package.json");
  if (copied.has(dir)) return;
  copied.add(dir);
  const target = join(out, "node_modules", name);
  cpSync(dir, target, {
    recursive: true,
    dereference: true,
    // The native `bb` binaries are 150 MB; WASM does the work on Lambda. The browser build is unused.
    filter: (src) => !/[\\/]bb\.js[\\/](build|dest[\\/]browser|src)([\\/]|$)/.test(src),
  });
  const deps = JSON.parse(readFileSync(pkgJson, "utf8")).dependencies ?? {};
  for (const dep of Object.keys(deps)) copyPackage(dep, dir);
}
copyPackage("@aztec-foundation/bb.js", apiDir);

// 3. The circuit and the reference string. Missing CRS files are downloaded once.
cpSync(join(root, "packages/shared/zk/eligibility.json"), join(out, "eligibility.json"));

// A dedicated folder: ~/.bb-crs may hold much larger files from other projects. bb.js downloads
// exactly what verification needs (2^19 points, about 54 MB) when the folder has nothing yet.
const needed = [
  "bn254_g1.dat",
  "bn254_g1_compressed.dat",
  "bn254_g2.dat",
  "grumpkin_g1_v2.flat.dat",
];
const crsDir = join(tmpdir(), "todoke-crs");
mkdirSync(crsDir, { recursive: true });
if (!needed.every((f) => existsSync(join(crsDir, f)))) {
  console.log(`Downloading the CRS into ${crsDir} (once) ...`);
  const bb = createRequire(join(apiDir, "package.json"))("@aztec-foundation/bb.js");
  const api = await bb.Barretenberg.initSingleton({
    backend: bb.BackendType.Wasm,
    crsPath: crsDir,
  });
  await api.destroy();
}
mkdirSync(join(out, "crs"), { recursive: true });
for (const f of needed) cpSync(join(crsDir, f), join(out, "crs", f));

// 4. Report the size (Lambda allows 250 MB unzipped).
function size(path) {
  const s = statSync(path);
  return s.isDirectory() ? readdirSync(path).reduce((n, f) => n + size(join(path, f)), 0) : s.size;
}
console.log(
  `Lambda bundle: ${(size(out) / 1048576).toFixed(1)} MB in ${pathToFileURL(out).pathname}`,
);
