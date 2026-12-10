import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const repo = path.resolve(import.meta.dirname, "..");

export default defineConfig({
  root: path.join(repo, "app"),
  publicDir: path.join(repo, "public"),
  plugins: [react()],
  server: { fs: { allow: [repo] } },
});
