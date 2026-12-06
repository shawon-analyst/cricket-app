/**
 * Vercel serves `dist-web/index.html` at the deployment root. Vite keeps the
 * input file's name, so the web entry (`web.html`) is renamed after the build.
 */
import { existsSync, renameSync, rmSync } from "node:fs";

const from = "dist-web/web.html";
const to = "dist-web/index.html";

if (existsSync(from)) {
  rmSync(to, { force: true });
  renameSync(from, to);
}

if (!existsSync(to)) {
  console.error("Expected dist-web/index.html after the web build.");
  process.exit(1);
}

console.log("Web build ready: dist-web/index.html");
