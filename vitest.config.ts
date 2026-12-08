import { defineConfig } from "vitest/config";
import path from "path";

const templateRoot = path.resolve(import.meta.dirname);

export default defineConfig({
  root: templateRoot,
  resolve: {
    alias: {
      "@": path.resolve(templateRoot, "client", "src"),
      "@shared": path.resolve(templateRoot, "shared"),
      "@assets": path.resolve(templateRoot, "attached_assets"),
    },
  },
  test: {
    environment: "node",
    include: ["server/**/*.test.ts", "server/**/*.spec.ts"],
    // Slow CI/Termux hosts need more than the 5s default just to import the
    // module graph (see server/db.test.ts); raise the budget instead of
    // flaking whole files.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
