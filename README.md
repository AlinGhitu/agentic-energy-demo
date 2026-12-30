# Agentic energy demo

Two fictional websites for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).
Each publishes its agents as JSON and runs them in the visitor's browser, with the visitor's own AI key.
Neither site has server code. Every company, tariff, meter and figure is invented.

| Site | What its agents do | Network |
| --- | --- | --- |
| Demo Energy Supplier (`sites/supplier`) | Compare tariffs, explain usage and bills, submit a meter reading, prepare and sign a tariff change | `energy_supplier` |
| Demo Solar Installer (`sites/installer`) | Estimate a solar system size, book a site survey | `solar_installer` |

The installer's agent can ask the supplier's agent for one number, the yearly usage in kWh. The visitor
sees a card first, and nothing reaches the supplier before they agree.

## Run it

You need Node.js 22.12 or newer.

```shell
npm ci
npm run build
npm run serve:supplier    # http://127.0.0.1:8080/
npm run serve:installer   # http://localhost:8081/, in a second terminal
```

Open the two sites at exactly these addresses. On one shared host name, the runtime's key cookie would
reach both. In **AI model settings**, connect Otari or OpenRouter, or paste a key from Google AI Studio,
Groq, OpenAI or Anthropic. Use a key with a low spending limit. When you finish, select **Delete setup**
under **Advanced settings (optional)** and close the tab.

Try "Which tariff is cheapest at 300 kWh a month?" on the supplier, and "What system size do I need?" on
the installer.

## What the agents may do

| Effect | Actions | Behaviour |
| --- | --- | --- |
| read | `list_tariffs`, `estimate_cost`, `get_consumption`, `project_next_bill`, `get_invoices`, `get_contract`, `share_annual_usage`; `get_installer_info`, `estimate_system_size` | Run at once |
| write | `submit_meter_reading`, `prepare_tariff_change`, `request_multisite_offer` | Run at once. Undo them on the page |
| irreversible | `submit_tariff_change`; `request_site_survey` | Wait for the visitor to confirm in a dialog |

The site's code sets each effect, and a model cannot change it. Only `share_annual_usage` is open to
another site, and it returns `{ "annual_kwh": … }` and nothing else. Each page lists every action its
agents ran, with arguments and result.

## Check it

```shell
npm run typecheck
npm test
npm run test:e2e       # both sites in Chromium, with a scripted model
npm run conformance    # the challenge's Stage 1 check; give two URLs to check public sites
```

## How it is built

- `sites/*/src/domain`: the business rules and the action definitions. Page forms and agents call the same methods.
- `sites/*/agent`: the agent network in HOCON, and its manifest settings.
- `packages/adapter`: a reusable adapter for Astro and Vue. A component declares an action, and the build
  publishes it. It has its own [README](packages/adapter/README.md) and a small example site.
- `packages/core`: the styles and date formats that both sites share.
- `vendor/agentify-website`: the reference browser runtime and build scripts, copied unchanged.
- `scripts/build-site.mjs`: sets the two sites' addresses and runs Astro.
- `site.config.json`: site names and local addresses.

For a public build, set `SUPPLIER_ORIGIN` and `INSTALLER_ORIGIN` to the two https origins. The host must
apply the `_headers` file, as Netlify and Cloudflare Pages do.

## Licence

MIT, see `LICENSE`. `vendor/agentify-website`, and the files that say they are adapted from it, are Apache-2.0.
The fonts, Barlow and Archivo, are OFL-1.1 and come from their `@fontsource` packages.
