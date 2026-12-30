<script setup lang="ts">
import { computed, nextTick, reactive, ref } from "vue";
import { grouped, openDialog, shortDate, shortMonth, type Refusal } from "@demo/core";
import { CONTRACT, METER, TARIFFS } from "../domain/data";
import type { Portal } from "../domain/portal";
import { SIGN_DIALOG } from "../domain/dialogs";

const { portal } = defineProps<{ portal: Portal }>();
const readings = portal.readings();
const highest = Math.max(...readings.map((reading) => reading.kwh));
const contract = computed(() => portal.getContract());
// Empty, so the old number cannot be sent by mistake.
const reading = reactive<{ kwh: number | ""; date: string }>({ kwh: "", date: portal.today() });
const change = reactive({ tariff_id: "green-12", effective_date: portal.earliestChange() });
const readingError = ref<Refusal | null>(null);
const changeError = ref<Refusal | null>(null);
const readingCard = ref<HTMLElement>();
const changeCard = ref<HTMLElement>();
const usageHeading = ref<HTMLElement>();

const refusalOf = (result: object) => ("reason" in result ? (result as Refusal) : null);

/** The control the visitor used is gone, so put the focus on what replaced it. */
async function focusIn(card: HTMLElement | undefined, target: string) {
  await nextTick();
  card?.querySelector<HTMLElement>(target)?.focus();
}
function submitReading() {
  readingError.value = refusalOf(portal.submitMeterReading({ meter_id: METER.id, kwh: Number(reading.kwh), date: reading.date }));
  if (!readingError.value) void focusIn(readingCard.value, ".result");
}
function undoReading(token: string) {
  portal.undo(token);
  void focusIn(readingCard.value, "input");
}
function prepareChange() {
  changeError.value = refusalOf(portal.prepareTariffChange({ ...change }));
  if (!changeError.value) void focusIn(changeCard.value, ".result");
}
function discardDraft(token: string) {
  portal.undo(token);
  void focusIn(changeCard.value, "select");
}
async function signChange() {
  const draft = portal.draft;
  if (!draft) return;
  const check = portal.checkTariffChange(draft.draft_id);
  if (!check.ok) {
    changeError.value = check;
  } else if (await openDialog(SIGN_DIALOG, check.rows)) {
    changeError.value = refusalOf(portal.submitTariffChange({ draft_id: draft.draft_id }));
    void focusIn(changeCard.value, ".result");
  }
}
function undoOffer(token: string) {
  portal.undo(token);
  usageHeading.value?.focus();
}
</script>

<template>
  <div class="grid">
    <section class="card" aria-labelledby="usage-heading">
      <h2 id="usage-heading" ref="usageHeading" tabindex="-1">Your usage</h2>
      <p class="figure">{{ grouped(portal.annualKwh()) }} kWh <span>in the last 12 months</span></p>
      <table>
        <thead><tr><th scope="col">Month</th><th scope="col">kWh</th><th scope="col"><span class="visually-hidden">Compared</span></th></tr></thead>
        <tbody>
          <tr v-for="row in readings" :key="row.month">
            <td class="nowrap">{{ shortMonth(row.month) }}</td>
            <td>{{ row.kwh }} <span v-if="row.unusual" class="flag">unusually high</span></td>
            <td class="bar-cell"><span class="bar" :class="{ unusual: row.unusual }" :style="{ width: `${(row.kwh / highest) * 100}%` }"></span></td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="card" aria-labelledby="contract-heading">
      <h2 id="contract-heading">Your contract</h2>
      <p>You are on <strong>{{ contract.tariff_name }}</strong> since {{ shortDate(CONTRACT.start) }}, with {{ contract.notice_days }} days' notice.</p>
      <table>
        <thead><tr><th scope="col">Tariff</th><th scope="col">Unit price (€/kWh)</th><th scope="col">Standing charge (€/month)</th></tr></thead>
        <tbody>
          <tr v-for="tariff in TARIFFS" :key="tariff.id">
            <td>{{ tariff.name }}<span v-if="tariff.green"> (green)</span> <span v-if="tariff.id === contract.tariff_id" class="tag">Your tariff</span></td>
            <td>{{ tariff.unit_price_eur_per_kwh.toFixed(3) }}</td>
            <td>{{ tariff.standing_charge_eur_per_month.toFixed(2) }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section ref="readingCard" class="card" aria-labelledby="reading-heading">
      <h2 id="reading-heading">Meter reading</h2>
      <div v-for="pending in portal.pendingReadings" :key="pending.undo_token" data-testid="pending-reading">
        <p class="result" tabindex="-1">{{ grouped(pending.index_kwh) }} kWh on {{ shortDate(pending.date) }} is <strong>pending</strong>.</p>
        <button class="quiet" type="button" @click="undoReading(pending.undo_token)">Undo reading</button>
      </div>
      <form v-if="!portal.pendingReadings.length" @submit.prevent="submitReading">
        <label for="reading-kwh">Meter reading in kWh</label>
        <input id="reading-kwh" v-model.number="reading.kwh" type="number" required :aria-invalid="readingError?.field === 'kwh'" :aria-describedby="readingError?.field === 'kwh' ? 'reading-hint reading-error' : 'reading-hint'" />
        <p id="reading-hint" class="hint">Last reading: {{ grouped(METER.last_index_kwh) }} kWh</p>
        <label for="reading-date">Reading date</label>
        <input id="reading-date" v-model="reading.date" type="date" required :aria-invalid="readingError?.field === 'date'" :aria-describedby="readingError?.field === 'date' ? 'reading-error' : undefined" />
        <button>Submit reading</button>
      </form>
      <p id="reading-error" class="error" role="alert">{{ readingError?.reason }}</p>
    </section>

    <section ref="changeCard" class="card" aria-labelledby="change-heading">
      <h2 id="change-heading">Change tariff</h2>
      <div v-if="portal.draft" data-testid="change-draft">
        <p class="result" tabindex="-1">{{ portal.draft.tariff_name }} from {{ shortDate(portal.draft.effective_date) }}: <strong>{{ portal.draft.state === "signed" ? "signed" : "draft, not signed" }}</strong>.</p>
        <template v-if="portal.draft.state === 'draft'">
          <button type="button" @click="signChange">Review and sign</button>
          <button class="quiet" type="button" @click="discardDraft(portal.draft.draft_id)">Discard draft</button>
        </template>
      </div>
      <form v-else @submit.prevent="prepareChange">
        <label for="change-tariff">New tariff</label>
        <select id="change-tariff" v-model="change.tariff_id" :aria-invalid="changeError?.field === 'tariff_id'" :aria-describedby="changeError?.field === 'tariff_id' ? 'change-error' : undefined">
          <option v-for="tariff in TARIFFS" :key="tariff.id" :value="tariff.id">{{ tariff.name }}</option>
        </select>
        <label for="change-date">Start date</label>
        <input id="change-date" v-model="change.effective_date" type="date" required :aria-invalid="changeError?.field === 'effective_date'" :aria-describedby="changeError?.field === 'effective_date' ? 'change-error' : undefined" />
        <button>Prepare change</button>
      </form>
      <p id="change-error" class="error" role="alert">{{ changeError?.reason }}</p>
    </section>

    <section v-for="offer in portal.offers" :key="offer.undo_token" class="card wide" aria-label="Multi-site offer request">
      <h2>Multi-site offer request</h2>
      <p>{{ offer.sites.map((site) => `${site.label} (${grouped(site.annual_kwh)} kWh)`).join(", ") }}. Total {{ grouped(offer.total_annual_kwh) }} kWh a year, {{ offer.status }}.</p>
      <button class="quiet" type="button" @click="undoOffer(offer.undo_token)">Undo request</button>
    </section>
  </div>
</template>

<style>
.bar-cell { width: 45%; }
.bar { display: block; height: 10px; border-radius: 2px; background: var(--brand); }
.bar.unusual { background: #c66a00; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
