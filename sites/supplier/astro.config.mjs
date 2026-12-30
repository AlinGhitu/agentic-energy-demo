import vue from "@astrojs/vue";
import agents from "@demo/agent-adapter/astro";
import { defineConfig, fontProviders } from "astro/config";
import { agentOptions } from "../../scripts/site-options.mjs";

export default defineConfig({
  integrations: [vue(), agents(agentOptions("supplier"))],
  fonts: [{
    provider: fontProviders.local(),
    name: "Barlow",
    cssVariable: "--font",
    fallbacks: ["Arial", "sans-serif"],
    options: { variants: [400, 500, 600, 700].map((weight) => ({ weight, style: "normal", src: [`@fontsource/barlow/files/barlow-latin-${weight}-normal.woff2`] })) },
  }],
  // Inline scripts would need 'unsafe-inline' in the Content-Security-Policy.
  vite: { build: { assetsInlineLimit: 0 } },
});
