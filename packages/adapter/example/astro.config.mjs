import vue from "@astrojs/vue";
import agents from "@demo/agent-adapter/astro";
import { defineConfig } from "astro/config";

export default defineConfig({
  integrations: [
    vue(),
    agents({
      name: "Demo Bike Workshop",
      network: "bike_workshop",
      frontMan: "workshop_assistant",
      description: "See the free repair slots and book one.",
      sampleQueries: ["When can I bring my bike?", "Book the first free slot."],
      theme: "#0b5c4a",
      hocon: "./agent/network.hocon",
      skill: "../../../vendor/agentify-website",
    }),
  ],
  // Inline scripts would need 'unsafe-inline' in the Content-Security-Policy.
  vite: { build: { assetsInlineLimit: 0 } },
});
