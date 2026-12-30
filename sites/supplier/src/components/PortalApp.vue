<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { openDialog } from "@demo/core";
import { CONTRACT, METER, TARIFFS } from "../domain/data";
import type { Portal } from "../domain/portal";
import { SIGN_DIALOG } from "../domain/dialogs";

const { portal } = defineProps<{ portal: Portal }>();
const readings = portal.readings();
const highest = Math.max(...readings.map((reading) => reading.kwh));
const contract = computed(() => portal.getContract());
const reading = reactive({ kwh: METER.last_index_kwh, date: portal.today() });
const change = reactive({ tariff_id: "green-12", effective_date: portal.earliestChange() });
const readingError = ref("");
const changeError = ref("");

function reasonOf(result: object): string {
  return "reason" in result ? String(result.reason) : "";
}
function submitReading() {
  readingError.value = reasonOf(portal.submitMeterReading({ meter_id: METER.id, ...reading }));
}
function prepareChange() {
  changeError.value = reasonOf(portal.prepareTariffChange({ ...change }));
}
async function signChange() {
  const draft = portal.draft;
  if (!draft) return;
  const check = portal.checkTariffChange(draft.draft_id);
  if (!check.ok) {
    changeError.value = check.reason;
  } else if (await openDialog(SIGN_DIALOG, check.rows)) {
    changeError.value = reasonOf(portal.submitTariffChange({ draft_id: draft.draft_id }));
  }
}
</script>

<template>
  <div class="grid">
    <section class="card" aria-labelledby="usage-heading">
      <h2 id="usage-heading">Usage, last 12 months</h2>
      <table>
        <thead><tr><th scope="col">Month</th><th scope="col">kWh</th><th scope="col"><span class="visually-hidden">Compared</span></th></tr></thead>
        <tbody>
          <tr v-for="row in readings" :key="row.month">
            <td class="nowrap">{{ row.month }}</td>
            <td>{{ row.kwh }} <span v-if="row.unusual" class="flag">unusual</span></td>
            <td class="bar-cell"><span class="bar" :class="{ unusual: row.unusual }" :style="{ width: `${(row.kwh / highest) * 100}%` }"></span></td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="card" aria-labelledby="contract-heading">
      <h2 id="contract-heading">Your contract</h2>
      <p>You are on <strong>{{ contract.tariff_name }}</strong> since {{ CONTRACT.start }}, with {{ contract.notice_days }} days' notice.</p>
      <table>
        <thead><tr><th scope="col">Tariff</th><th scope="col">€/kWh</th><th scope="col">€/month</th></tr></thead>
        <tbody>
          <tr v-for="tariff in TARIFFS" :key="tariff.id">
            <td>{{ tariff.name }}<span v-if="tariff.green"> (green)</span></td>
            <td>{{ tariff.unit_price_eur_per_kwh.toFixed(3) }}</td>
            <td>{{ tariff.standing_charge_eur_per_month.toFixed(2) }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="card" aria-labelledby="reading-heading">
      <h2 id="reading-heading">Meter reading</h2>
      <div v-for="pending in portal.pendingReadings" :key="pending.undo_token" data-testid="pending-reading">
        <p>{{ pending.index_kwh }} kWh on {{ pending.date }} is <strong>pending</strong>.</p>
        <button class="quiet" type="button" @click="portal.undo(pending.undo_token)">Undo reading</button>
      </div>
      <form v-if="!portal.pendingReadings.length" @submit.prevent="submitReading">
        <label for="reading-kwh">Number on the meter (last: {{ METER.last_index_kwh }})</label>
        <input id="reading-kwh" v-model.number="reading.kwh" type="number" required />
        <label for="reading-date">Read on</label>
        <input id="reading-date" v-model="reading.date" type="date" required />
        <button>Submit reading</button>
      </form>
      <p class="error" role="alert">{{ readingError }}</p>
    </section>

    <section class="card" aria-labelledby="change-heading">
      <h2 id="change-heading">Change tariff</h2>
      <div v-if="portal.draft" data-testid="change-draft">
        <p>{{ portal.draft.tariff_name }} from {{ portal.draft.effective_date }}: <strong>{{ portal.draft.state === "signed" ? "signed" : "draft, not signed" }}</strong>.</p>
        <template v-if="portal.draft.state === 'draft'">
          <button type="button" @click="signChange">Review and sign</button>
          <button class="quiet" type="button" @click="portal.undo(portal.draft.draft_id)">Discard draft</button>
        </template>
      </div>
      <form v-else @submit.prevent="prepareChange">
        <label for="change-tariff">New tariff</label>
        <select id="change-tariff" v-model="change.tariff_id">
          <option v-for="tariff in TARIFFS" :key="tariff.id" :value="tariff.id">{{ tariff.name }}</option>
        </select>
        <label for="change-date">Start date</label>
        <input id="change-date" v-model="change.effective_date" type="date" required />
        <button>Prepare change</button>
      </form>
      <p class="error" role="alert">{{ changeError }}</p>
    </section>

    <section v-for="offer in portal.offers" :key="offer.undo_token" class="card wide" aria-label="Multi-site offer request">
      <h2>Multi-site offer request</h2>
      <p>{{ offer.sites.map((site) => `${site.label} (${site.annual_kwh} kWh)`).join(", ") }}. Total {{ offer.total_annual_kwh }} kWh a year, {{ offer.status }}.</p>
      <button class="quiet" type="button" @click="portal.undo(offer.undo_token)">Undo request</button>
    </section>

    <section class="card wide log" aria-labelledby="log-heading">
      <h2 id="log-heading">What the assistant did</h2>
      <p v-if="!portal.log.length">Nothing yet. Every action it runs on this page appears here.</p>
      <details v-for="entry in portal.log" :key="entry.id" data-testid="log-entry">
        <summary>{{ entry.time }} {{ entry.name }} ({{ entry.effect }})</summary>
        <pre>Arguments: {{ JSON.stringify(entry.args) }}</pre>
        <pre>Result: {{ JSON.stringify(entry.result, null, 1) }}</pre>
      </details>
    </section>
  </div>
</template>

<style>
.bar-cell { width: 45%; }
.bar { display: block; height: 10px; border-radius: 2px; background: var(--brand); }
.bar.unusual { background: #c66a00; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
