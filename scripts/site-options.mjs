// What the two sites' Astro configs share: names, addresses and the adapter's options.
// Set SUPPLIER_ORIGIN and INSTALLER_ORIGIN for a public build. The defaults are the local servers.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const readJson = (file) => JSON.parse(readFileSync(new URL(file, root), "utf8"));

export const config = readJson("site.config.json");

export const originOf = (site) => new URL(process.env[config[site].originVariable] || config[site].localOrigin).origin;

if (Object.values(config).filter((entry) => process.env[entry.originVariable]).length === 1) {
  throw new Error("Set both SUPPLIER_ORIGIN and INSTALLER_ORIGIN, or neither.");
}

/** Options for the adapter's Astro integration. */
export function agentOptions(site) {
  const agent = readJson(`sites/${site}/agent/site.json`);
  return {
    name: config[site].name,
    network: config[site].network,
    frontMan: agent.front_man,
    description: agent.description,
    sampleQueries: agent.sample_queries,
    theme: agent.theme,
    tags: ["energy"],
    hocon: "./agent/network.hocon",
    skill: fileURLToPath(new URL("vendor/agentify-website", root)),
    values: {
      SUPPLIER_NAME: config.supplier.name,
      SUPPLIER_NETWORK: config.supplier.network,
      SUPPLIER_NETWORK_URL: `${originOf("supplier")}/${config.supplier.network}`,
    },
    partners: agent.calls.map(originOf),
    linkAction: agent.link_action,
    bridge: agent.called_by.length ? { module: "./src/bridge-actions.ts", callers: agent.called_by.map(originOf) } : undefined,
  };
}
