import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Relative base so the built site works from a GitHub Pages project
// subpath (https://<user>.github.io/udon-konekone/) and from any
// static file host. Everything is bundled locally: no CDN at runtime.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
});
