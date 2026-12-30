<script setup lang="ts">
import { NO_INPUT, openDialog, refuse, type Review } from "@demo/agent-adapter";
import { useAgentAction } from "@demo/agent-adapter/vue";
import { computed, ref } from "vue";

const slots = ["Monday 9:00", "Monday 14:00", "Tuesday 10:00"];
const booked = ref<string | null>(null);
const free = computed(() => slots.filter((slot) => slot !== booked.value));

const QUESTION = { title: "Book this slot?", sentence: "You cannot cancel it on this page.", confirm: "Book it", decline: "Don't book" };

function check(slot: string): Review {
  if (booked.value) return refuse(`You already have ${booked.value}.`);
  return slots.includes(slot) ? { ok: true, rows: { Slot: slot } } : refuse("There is no such slot.");
}
function book(slot: string) {
  const review = check(slot);
  if (!review.ok) return review;
  booked.value = slot;
  return { ok: true, slot };
}
async function ask(slot: string) {
  const review = check(slot);
  if (review.ok && (await openDialog(QUESTION, review.rows))) book(slot);
}

// The page's buttons and the agents share the code above.
useAgentAction({
  name: "get_free_slots",
  description: "Read the repair slots that are free.",
  effect: "read",
  inputSchema: NO_INPUT,
  execute: () => ({ free: free.value }),
  summary: () => "Read the free slots.",
});
useAgentAction({
  name: "book_slot",
  description: "Book one repair slot. It cannot be undone, and the browser asks the visitor first.",
  effect: "irreversible",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["slot"],
    properties: { slot: { type: "string", description: "A slot from website_get_free_slots." } },
  },
  confirm: { ...QUESTION, review: ({ slot }) => check(slot) },
  execute: ({ slot }) => book(slot),
  summary: (_args, { slot }) => `Booked ${slot}.`,
});
</script>

<template>
  <section aria-labelledby="slots-heading">
    <h2 id="slots-heading">Repair slots</h2>
    <p v-if="booked" role="status">Booked: {{ booked }}</p>
    <ul v-else>
      <li v-for="slot in free" :key="slot">{{ slot }} <button type="button" @click="ask(slot)">Book</button></li>
    </ul>
  </section>
</template>
