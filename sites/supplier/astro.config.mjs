import vue from "@astrojs/vue";
import { defineConfig, fontProviders } from "astro/config";

// scripts/build-site.mjs fills .generated with the runtime and the published agent files.
export default defineConfig({
  publicDir: "./.generated",
  integrations: [vue()],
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
