# Agent adapter for Astro and Vue

Lets a static site offer actions to agents that run in the visitor's browser, on the
[agentic-web](https://github.com/cognizant-ai-labs/agentic-web) reference runtime. You declare each
action in the component that owns it. The build finds it there and writes the agent manifest, so you
do not keep a second list by hand.

| Part | Import | What it does |
| --- | --- | --- |
| Core | `@demo/agent-adapter` | Declares actions, starts the assistant, asks before an irreversible action, keeps the visitor's log. No framework |
| Vue | `@demo/agent-adapter/vue` | `useAgentAction()`, for an action that lives as long as its component |
| Astro | `@demo/agent-adapter/astro` | Collects the actions at build and writes the published files |

Both demo sites in this repository use it. [`example`](example) is the smallest complete site.

## Declare an action

```vue
<script setup lang="ts">
import { NO_INPUT } from "@demo/agent-adapter";
import { useAgentAction } from "@demo/agent-adapter/vue";

useAgentAction({
  name: "get_free_slots",
  description: "Read the repair slots that are free.",
  effect: "read",
  inputSchema: NO_INPUT,
  execute: () => ({ free: ["Monday 9:00"] }),
  summary: () => "Read the free slots.",
});
</script>
```

- `effect` is `read`, `write` or `irreversible`. The runtime runs a read or a write at once. Give the
  visitor a way to undo a write.
- An `irreversible` action needs `confirm`: the words of the dialog, and `review`, your own check of
  the arguments. If the check refuses, no dialog opens and the agent gets the reason. TypeScript
  rejects an irreversible action without it.
- `summary` is the sentence the visitor sees in the log after the action worked.
- To refuse a request, return `refuse("The reason.")`. Nothing else is needed.

Outside Vue, call `declareAgentAction()` with the same object. It returns a function that takes the
action away.

## Set up a site

1. Add the integration to `astro.config.mjs`. The options are described in [`src/astro.mjs`](src/astro.mjs).

   ```js
   integrations: [vue(), agents({
     name: "Demo Bike Workshop",
     network: "bike_workshop",
     frontMan: "workshop_assistant",
     description: "See the free repair slots and book one.",
     sampleQueries: ["When can I bring my bike?"],
     theme: "#0b5c4a",
     hocon: "./agent/network.hocon",
     skill: "../../../vendor/agentify-website",
   })],
   ```

2. Write the agents in the HOCON file. An agent may use an action when its `tools` list has
   `website_<name>`. The build stops if an action is in no agent's list.
3. Put `<Assistant>` on the page, and call `startAssistant({ greeting, log })` in the page's script
   after you mount the components.
4. Set the CSS variables `--font`, `--ink`, `--muted`, `--line`, `--field` and `--brand`.

`astro build` then adds to the output folder:

- `agent-manifest.json` and `<network>.network.json`, which the runtime and other sites read
- `agent-actions.json`, with the name, description, effect and input schema of each action
- the runtime, the bridge for partner sites, and `_headers` for Netlify and Cloudflare Pages

## Limits

- The build sees an action only if Astro renders its component. A component with `client:only`, or one
  behind a `v-if` that is false at build, is missed.
- `astro dev` shows the page without the assistant. Use `astro build` and a static server.
- An action keeps its description, effect and schema while the page is open.
- It is part of this repository and is not on npm. It needs the reference skill, which is in
  `vendor/agentify-website`.

`src/assistant.ts` and `src/assistant.css` are adapted from that skill (Apache-2.0). The rest is MIT.
