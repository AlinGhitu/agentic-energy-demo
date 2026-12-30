import { defineConfig } from "@playwright/test";

// Run "npm run build" first. The two sites need two host names, as in production.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  timeout: 15_000,
  webServer: [
    { command: "node tests/e2e/serve.mjs sites/supplier/dist 8080", url: "http://127.0.0.1:8080/", reuseExistingServer: false },
    { command: "node tests/e2e/serve.mjs sites/installer/dist 8081", url: "http://127.0.0.1:8081/", reuseExistingServer: false },
  ],
});
