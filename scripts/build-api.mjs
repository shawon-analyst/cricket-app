/**
 * Bundle the Vercel API entry into a single self-contained ES module.
 *
 * Vercel's Node builder transpiles `api/*.ts` but leaves relative imports
 * extensionless. With `"type": "module"` Node then fails to resolve
 * `../server/router` at runtime. Bundling the entry here inlines every local
 * module, so the deployed function has no extensionless relative imports.
 *
 * Bare packages (`@libsql/client`, `drizzle-orm`, `hash-wasm`, `zod`, ...) stay
 * external and are traced from `node_modules` by Vercel, exactly as before.
 */
import { build } from "esbuild";
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";

const outfile = path.join("api", "[...path].mjs");

mkdirSync("api", { recursive: true });

await build({
  entryPoints: [path.join("server", "vercel-entry.ts")],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  packages: "external",
  sourcemap: false,
  legalComments: "none",
  logLevel: "info",
});

if (!existsSync(outfile)) {
  console.error(`Expected the API bundle at ${outfile}.`);
  process.exit(1);
}

const size = statSync(outfile).size;
console.log(`API bundle ready: ${outfile} (${(size / 1024).toFixed(1)} kB)`);
