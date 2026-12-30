// Astro integration. When Astro renders the pages, declareAgentAction and useAgentAction
// report each action here. After the build this writes the runtime and the published agent
// files next to the pages, and has the reference build script check them.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as bundle } from "esbuild";

/** page-actions.ts reports to the Map under this key. */
const COLLECTOR = Symbol.for("agent-adapter.actions");

/**
 * @typedef {object} AgentOptions
 * @property {string} name The site's name, as visitors see it.
 * @property {string} network The network's name in the published files, such as "energy_supplier".
 * @property {string} frontMan The agent that visitors and partner sites talk to.
 * @property {string} description What the site's agents can do, in one sentence.
 * @property {string[]} sampleQueries Example questions.
 * @property {string} theme The assistant's main colour, as a hex code.
 * @property {string} hocon The agent network, as a path from the Astro root.
 * @property {string} skill The folder of the reference agentify-website skill, as a path from the Astro root.
 * @property {string[]} [tags] Extra tags for the manifest.
 * @property {Record<string, string>} [values] Your own @MARKERS@ in the HOCON file.
 * @property {string[]} [partners] Origins of the sites that this site's agents may call.
 * @property {string} [linkAction] The read action that returns partner links. The partner rules name it.
 * @property {{ module: string, callers: string[] }} [bridge] A module that exports
 *   registerActions(registry), and the origins that may call it. The module reads those
 *   origins from the constant __CALLER_ORIGINS__.
 */

/**
 * @param {AgentOptions} options
 * @returns {import("astro").AstroIntegration}
 */
export default function agents(options) {
  /** @type {Map<string, import("./page-actions").PublishedAction>} */
  const actions = new Map();
  let root = "";
  return {
    name: "agent-adapter",
    hooks: {
      "astro:config:done": ({ config }) => {
        root = fileURLToPath(config.root);
      },
      "astro:build:start": () => {
        actions.clear();
        globalThis[COLLECTOR] = actions;
      },
      "astro:build:done": async ({ dir, pages, logger }) => {
        delete globalThis[COLLECTOR];
        if (!actions.size) {
          throw new Error("No page declares an agent action. Call useAgentAction or declareAgentAction in a part of the page that Astro renders at build.");
        }
        await publish(options, root, fileURLToPath(dir), [...actions.values()], pages.map((page) => `/${page.pathname}`), logger);
        logger.info(`Published ${actions.size} actions: ${[...actions.keys()].join(", ")}`);
      },
    },
  };
}

async function publish(options, root, out, actions, pages, logger) {
  const { name, network, frontMan, description, sampleQueries, theme, tags = [], values = {}, partners = [], linkAction, bridge } = options;
  const skill = path.resolve(root, options.skill);
  if (partners.length && !linkAction) throw new Error("A site with partners needs linkAction, the read action that returns their links.");

  const rule = async (file) => (await readFile(new URL(`../rules/${file}_rules.txt`, import.meta.url), "utf8")).trim();
  const markers = {
    SITE_NAME: name,
    NETWORK: network,
    SAMPLE_QUERIES: JSON.stringify(sampleQueries),
    GROUNDING_RULES: await rule("grounding"),
    PARTNER_RULES: (await rule("partner")).replaceAll("<read_action>", linkAction ?? ""),
    CRUSE_RULES: await rule("cruse"),
    ...values,
  };
  const source = await readFile(path.resolve(root, options.hocon), "utf8");
  const hocon = source.replace(/@([A-Z_]+)@/g, (marker, key) => markers[key] ?? marker);
  const json = (file, value) => writeFile(path.join(out, file), `${JSON.stringify(value, null, 2)}\n`);

  await mkdir(path.join(out, "bridge"), { recursive: true });
  await cp(path.join(skill, "runtime"), path.join(out, "runtime"), { recursive: true });
  await writeFile(path.join(out, `${network}.hocon`), hocon);
  await json("links.json", { version: 1, networks: { [network]: {} } });
  await json("agent-actions.json", { version: 1, actions });
  // The runtime imports this file by URL, outside the page's bundle. startAssistant sets the hook.
  await writeFile(path.join(out, "site-actions.js"), "export const registerActions = (actions) => globalThis.__agentAdapterConnect(actions);\n");
  await json("agent-manifest.json", {
    brand: `${name} Assistant`,
    networks: [{ name: network, front_man: frontMan, hocon: `./${network}.network.json`, description, tags: ["agentified-website", ...tags], sample_queries: sampleQueries }],
    llm_router: { base_url: "https://api.otari.ai/api/v1", mock: false, byok_router: "https://api.otari.ai/api/v1" },
    allowed_peers: partners,
    peer_policy: { mode: "closed", deny_origins: [], note: partners.length ? "Calls only the partner sites in allowed_peers, after the visitor agrees." : "Local agents and page-local actions only." },
    agent_mcp: { protocol: "nsdeploy-agent-mcp/v1", network, front_man: frontMan, available: false, reason: "This is a static bundle; a public MCP facade requires an application host." },
    theme: { primary: theme },
    linking: { protocol: "nsdeploy-link/v1", exports: [{ network, front_man: frontMan, aliases: [network, frontMan], url: network }], imports: [], link_updates: { mode: "browser-local" } },
    deployment: { mode: "static", self_contained_runtime: true, browser_mock: false, direct_byok: true, direct_mcp_requires_cors: true, public_mcp_facade: false },
    actions: { version: 1, module: "./site-actions.js", bridge: "./bridge/action-bridge.html", agentTools: actions.map((action) => action.name) },
  });
  if (bridge) {
    await bundle({
      entryPoints: [path.resolve(root, bridge.module)],
      outfile: path.join(out, "bridge/bridge-actions.js"),
      bundle: true,
      format: "esm",
      target: "es2022",
      logLevel: "warning",
      define: { __CALLER_ORIGINS__: JSON.stringify(bridge.callers) },
    });
  }
  // It writes the network JSON, the discovery files and the bridge page, and fails on any
  // mistake, such as an action that no agent lists in its tools.
  execFileSync(process.execPath, [path.join(skill, "scripts/build_network.mjs"), path.join(out, `${network}.hocon`), "--manifest", path.join(out, "agent-manifest.json")], { stdio: "inherit" });

  if (existsSync(path.join(out, "_headers"))) {
    logger.warn("Kept the site's own _headers file. Compare it with the one the adapter writes when there is none.");
  } else {
    await writeFile(path.join(out, "_headers"), headers(network, partners, pages));
  }
}

/** Netlify and Cloudflare Pages read this file. */
function headers(network, partners, pages) {
  const open = ["agent-manifest.json", "agent-actions.json", `${network}.network.json`, "links.json", "agent-mcp.json", ".well-known/nsdeploy.json", ".well-known/nsdeploy-agent.json"];
  const loopback = partners.filter((origin) => origin.startsWith("http:"));
  const policy = [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
    // The visitor picks the AI provider, so any https host is allowed.
    ["connect-src 'self' https:", ...loopback].join(" "), ["frame-src 'self'", ...partners].join(" "),
    "worker-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
  ].join("; ");
  return `${[
    "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin",
    // Not on every path: the sandbox worker has its own policy, and partner sites load the bridge.
    ...pages.map((page) => `${page}\n  Content-Security-Policy: ${policy}`),
    ...open.map((file) => `/${file}\n  Access-Control-Allow-Origin: *`),
    "/runtime/sandbox-worker.js\n  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'",
  ].join("\n")}\n`;
}
