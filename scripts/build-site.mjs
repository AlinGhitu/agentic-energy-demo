// Build one site: node scripts/build-site.mjs <supplier|installer>
// Fills sites/<site>/.generated with the runtime and the published agent files, then runs Astro.
// Set SUPPLIER_ORIGIN and INSTALLER_ORIGIN for a public build. The defaults are the local servers.
import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as bundle } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const site = process.argv[2];
const config = JSON.parse(await readFile(path.join(root, "site.config.json"), "utf8"));
if (!Object.hasOwn(config, site ?? "")) throw new Error(`Usage: build-site.mjs <${Object.keys(config).join("|")}>`);

const originOf = (name) => new URL(process.env[config[name].originVariable] || config[name].localOrigin).origin;
const custom = Object.values(config).filter((entry) => process.env[entry.originVariable]);
if (custom.length === 1) throw new Error("Set both SUPPLIER_ORIGIN and INSTALLER_ORIGIN, or neither.");

const folder = path.join(root, "sites", site);
const out = path.join(folder, ".generated");
const vendor = path.join(root, "vendor/agentify-website");
const { name, network } = config[site];
const agent = JSON.parse(await readFile(path.join(folder, "agent/site.json"), "utf8"));
const rule = async (file) => (await readFile(path.join(root, "packages/core/agent", file), "utf8")).trim();

await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, "bridge"), { recursive: true });
await cp(path.join(vendor, "runtime"), path.join(out, "runtime"), { recursive: true });

const markers = {
  SITE_NAME: name,
  NETWORK: network,
  SAMPLE_QUERIES: JSON.stringify(agent.sample_queries),
  GROUNDING_RULES: await rule("grounding_rules.txt"),
  PARTNER_RULES: (await rule("partner_rules.txt")).replaceAll("website_<read_action>", "website_get_installer_info"),
  CRUSE_RULES: await rule("cruse_rules.txt"),
  SUPPLIER_NAME: config.supplier.name,
  SUPPLIER_NETWORK: config.supplier.network,
  SUPPLIER_NETWORK_URL: `${originOf("supplier")}/${config.supplier.network}`,
};
const source = await readFile(path.join(folder, "agent/network.hocon"), "utf8");
const hocon = source.replace(/@([A-Z_]+)@/g, (marker, key) => markers[key] ?? marker);
const hoconFile = path.join(out, `${network}.hocon`);
await writeFile(hoconFile, hocon);

const peers = agent.calls.map(originOf);
const manifest = {
  brand: `${name} Assistant`,
  networks: [{ name: network, front_man: agent.front_man, hocon: `./${network}.network.json`, description: agent.description, tags: ["agentified-website", "energy"], sample_queries: agent.sample_queries }],
  llm_router: { base_url: "https://api.otari.ai/api/v1", mock: false, byok_router: "https://api.otari.ai/api/v1" },
  allowed_peers: peers,
  peer_policy: { mode: "closed", deny_origins: [], note: peers.length ? "Calls only the partner sites in allowed_peers, after the visitor agrees." : "Local agents and page-local actions only." },
  agent_mcp: { protocol: "nsdeploy-agent-mcp/v1", network, front_man: agent.front_man, available: false, reason: "This is a static bundle; a public MCP facade requires an application host." },
  theme: { primary: agent.theme },
  linking: { protocol: "nsdeploy-link/v1", exports: [{ network, front_man: agent.front_man, aliases: [network, agent.front_man], url: network }], imports: [], link_updates: { mode: "browser-local" } },
  deployment: { mode: "static", self_contained_runtime: true, browser_mock: false, direct_byok: true, direct_mcp_requires_cors: true, public_mcp_facade: false },
  actions: { version: 1, module: "./site-actions.js", bridge: "./bridge/action-bridge.html", agentTools: agent.actions },
};
const manifestFile = path.join(out, "agent-manifest.json");
await writeFile(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
await writeFile(path.join(out, "links.json"), `${JSON.stringify({ version: 1, networks: { [network]: {} } }, null, 2)}\n`);
// The runtime imports this file by URL, outside the page's bundle. The page's bundle sets the hook.
await writeFile(path.join(out, "site-actions.js"), "export const registerActions = (actions) => globalThis.__demoRegisterActions(actions);\n");

if (agent.called_by.length) {
  await bundle({
    entryPoints: [path.join(folder, "src/bridge-actions.ts")],
    outfile: path.join(out, "bridge/bridge-actions.js"),
    bundle: true,
    format: "esm",
    target: "es2022",
    define: { __CALLER_ORIGINS__: JSON.stringify(agent.called_by.map(originOf)) },
  });
}

const run = (command, args, options) => execFileSync(command, args, { stdio: "inherit", ...options });
run(process.execPath, [path.join(vendor, "scripts/build_network.mjs"), hoconFile, "--manifest", manifestFile]);

// Netlify and Cloudflare Pages read _headers. The visitor picks the AI provider, so connect-src allows any https host.
const open = ["agent-manifest.json", `${network}.network.json`, "links.json", "agent-mcp.json", ".well-known/nsdeploy.json", ".well-known/nsdeploy-agent.json"];
const loopback = peers.filter((origin) => origin.startsWith("http:"));
const policy = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
  ["connect-src 'self' https:", ...loopback].join(" "), ["frame-src 'self'", ...peers].join(" "),
  "worker-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
].join("; ");
const headers = [
  `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin`,
  `/\n  Content-Security-Policy: ${policy}`,
  ...open.map((file) => `/${file}\n  Access-Control-Allow-Origin: *`),
  "/runtime/sandbox-worker.js\n  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'",
];
await writeFile(path.join(out, "_headers"), `${headers.join("\n")}\n`);

run(process.execPath, [path.join(root, "node_modules/astro/bin/astro.mjs"), "build", "--root", folder], {
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1", PUBLIC_SUPPLIER_PAGE: `${originOf("supplier")}/`, PUBLIC_INSTALLER_PAGE: `${originOf("installer")}/` },
});
