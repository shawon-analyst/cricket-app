import path from "node:path";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * Vercel build for the public web app.
 *
 * Only `web.html` is built, and it is emitted as `index.html` so the deployment
 * root is the public scorebox. The native Tauri bundle keeps using the default
 * `vite.config.ts` and `dist/index.html`.
 *
 * `envDir: false` plus the explicit defines below guarantee the deployed web
 * app always calls its own origin. A developer's `.env.local` (which points the
 * native app at a cloud URL) must never leak into the Vercel bundle.
 */
export default defineConfig(({ mode }) => ({
  envDir: false,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "next/link": path.resolve(import.meta.dirname, "src/lib/next/link.tsx"),
      "next/navigation": path.resolve(import.meta.dirname, "src/lib/next/navigation.ts"),
    },
  },
  define: {
    "process.env.NODE_ENV": JSON.stringify(mode),
    "import.meta.env.VITE_APP_MODE": JSON.stringify("web"),
    "import.meta.env.VITE_CLOUD_API_URL": JSON.stringify(""),
  },
  build: {
    outDir: "dist-web",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: false,
    rollupOptions: {
      input: {
        index: path.resolve(import.meta.dirname, "web.html"),
      },
    },
  },
}));
