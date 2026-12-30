<script setup lang="ts">
import type { ActionLogEntry } from "./actions";

defineProps<{ log: ActionLogEntry[] }>();

const technical = ({ name, effect, args, result }: ActionLogEntry) =>
  `${effect ? `${name} (${effect})` : name}\nArguments: ${JSON.stringify(args)}\nResult: ${JSON.stringify(result, null, 1)}`;
</script>

<template>
  <section class="activity" aria-labelledby="log-heading">
    <h3 id="log-heading">What the assistant did</h3>
    <p v-if="!log.length">Nothing yet. Everything it does for you is listed here.</p>
    <ol v-else>
      <li v-for="entry in log" :key="entry.id" data-testid="log-entry">
        <p><time>{{ entry.time }}</time> {{ entry.summary }}</p>
        <details>
          <summary>Technical details</summary>
          <pre>{{ technical(entry) }}</pre>
        </details>
      </li>
    </ol>
  </section>
</template>
