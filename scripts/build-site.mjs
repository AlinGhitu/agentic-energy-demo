// Build one site: node scripts/build-site.mjs <supplier|installer>
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { config, originOf } from "./site-options.mjs";

const site = process.argv[2];
if (!Object.hasOwn(config, site ?? "")) throw new Error(`Usage: build-site.mjs <${Object.keys(config).join("|")}>`);

const inRoot = (file) => fileURLToPath(new URL(`../${file}`, import.meta.url));
execFileSync(process.execPath, [inRoot("node_modules/astro/bin/astro.mjs"), "build", "--root", inRoot(`sites/${site}`)], {
  stdio: "inherit",
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1", PUBLIC_SUPPLIER_PAGE: `${originOf("supplier")}/`, PUBLIC_INSTALLER_PAGE: `${originOf("installer")}/` },
});
