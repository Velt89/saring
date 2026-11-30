import { defineConfig } from "vite";

export default defineConfig({
  // Static single-page app. `vercel.json` serves dist/ as a static site.
  build: { outDir: "dist", sourcemap: false },
  server: { port: 5173 },
});
