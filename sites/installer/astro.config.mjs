import vue from "@astrojs/vue";
import { defineConfig, fontProviders } from "astro/config";

// scripts/build-site.mjs fills .generated with the runtime and the published agent files.
export default defineConfig({
  publicDir: "./.generated",
  integrations: [vue()],
  fonts: [{
    provider: fontProviders.local(),
    name: "Archivo",
    cssVariable: "--font",
    fallbacks: ["Arial", "sans-serif"],
    // One variable file, with the weight and width axes.
    options: { variants: [{ weight: "100 900", stretch: "62% 125%", style: "normal", src: ["@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2"] }] },
  }],
  // Inline scripts would need 'unsafe-inline' in the Content-Security-Policy.
  vite: { build: { assetsInlineLimit: 0 } },
});
