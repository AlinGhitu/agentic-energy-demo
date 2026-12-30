import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["sites/*/tests/**/*.test.ts", "packages/*/tests/**/*.test.ts"] } });
