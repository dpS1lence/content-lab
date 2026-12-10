import path from "node:path";
import { defineConfig } from "vite";

const repo = path.resolve(import.meta.dirname, "..");

export default defineConfig({
  root: path.join(repo, "dashboard"),
  // Serves /brand (the workspace's brand assets), /kit, /samples and /footage (the footage folder) for the Player; brand and footage are symlinks made on start.
  publicDir: path.join(repo, "public"),
  server: { fs: { allow: [repo] } },
  oxc: { jsx: { runtime: "automatic" } },
});
