import vue from "@astrojs/vue";
import { defineConfig } from "astro/config";

// scripts/build-site.mjs fills .generated with the runtime and the published agent files.
export default defineConfig({
  publicDir: "./.generated",
  integrations: [vue()],
  // Inline scripts would need 'unsafe-inline' in the Content-Security-Policy.
  vite: { build: { assetsInlineLimit: 0 } },
});
