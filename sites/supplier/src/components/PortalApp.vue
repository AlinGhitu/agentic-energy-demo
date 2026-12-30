<script setup lang="ts">
import { computed, nextTick, reactive, ref } from "vue";
import { openDialog, type Refusal } from "@demo/agent-adapter";
import { useAgentAction } from "@demo/agent-adapter/vue";
import { grouped, monthName, shortDate, shortMonth } from "@demo/core";
import { CONTRACT, METER, TARIFFS } from "../domain/data";
import type { Portal } from "../domain/portal";
import { supplierActions } from "../domain/actions";
import { SIGN_DIALOG } from "../domain/dialogs";

const { portal, example } = defineProps<{ portal: Portal; example: string }>();
supplierActions(portal).forEach(useAgentAction);
const readings = portal.readings();
const highest = Math.max(...readings.map((reading) => reading.kwh));
const unusual = readings.find((reading) => reading.unusual);
const annualKwh = portal.shareAnnualUsage().annual_kwh;
const wheels = [...String(annualKwh).padStart(5, "0")];
const tariffs = computed(() => portal.compareTariffs());
const contract = computed(() => portal.getContract());
// Empty, so the old number cannot be sent by mistake.
const reading = reactive<{ kwh: number | ""; date: string }>({ kwh: "", date: portal.today() });
const change = reactive({ tariff_id: "green-12", effective_date: portal.earliestChange() });
const readingError = ref<Refusal | null>(null);
const changeError = ref<Refusal | null>(null);
const readingCard = ref<HTMLElement>();
const changeCard = ref<HTMLElement>();
const changeHeading = ref<HTMLElement>();

const questions = [
  unusual ? `Why was my ${monthName(unusual.month)} bill so high?` : "What will my next bill be?",
  "Which tariff is cheapest for me?",
  "Submit a meter reading",
];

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
  changeHeading.value?.focus();
}
</script>

<template>
  <div class="stack">
    <section class="meter" aria-labelledby="meter-heading">
      <h1 id="meter-heading">Your electricity, last 12 months</h1>
      <div class="meter-row">
        <div class="reading" role="img" :aria-label="`${grouped(annualKwh)} kilowatt hours`">
          <div class="wheels"><span v-for="(digit, i) in wheels" :key="i" class="wheel">{{ digit }}</span></div>
          <span class="unit">kWh</span>
        </div>
        <p>This is the one number a solar installer can ask for. It is shared only if you allow it.</p>
      </div>
    </section>

    <section id="usage" aria-labelledby="usage-heading">
      <h2 id="usage-heading">{{ unusual ? `${monthName(unusual.month)} was unusually high` : "Your usage, month by month" }}</h2>
      <ol class="chart">
        <li v-for="row in readings" :key="row.month" :class="{ unusual: row.unusual }">
          <span class="visually-hidden">{{ shortMonth(row.month) }}: {{ row.kwh }} kWh{{ row.unusual ? ", unusually high" : "" }}</span>
          <span class="value" aria-hidden="true">{{ row.kwh }}</span>
          <span class="bar" aria-hidden="true" :style="{ height: `${Math.round((row.kwh / highest) * 190)}px` }"></span>
          <span aria-hidden="true">{{ shortMonth(row.month).slice(0, 3) }}</span>
        </li>
      </ol>
    </section>

    <div class="tariff-row">
      <section id="tariffs" aria-labelledby="tariffs-heading">
        <h2 id="tariffs-heading">{{ tariffs.saving_eur > 0 ? `${tariffs.cheapest} would cost you €${tariffs.saving_eur} less a year` : "You are on the cheapest tariff for your usage" }}</h2>
        <p>You are on {{ contract.tariff_name }} since {{ shortDate(CONTRACT.start) }}, with {{ contract.notice_days }} days' notice.</p>
        <div class="tariff-table" role="region" aria-label="Tariff comparison" tabindex="0">
          <table>
            <thead><tr><th scope="col">Tariff</th><th scope="col">€ a year at your usage</th><th scope="col">€ per kWh</th><th scope="col">€ standing, monthly</th></tr></thead>
            <tbody>
              <tr v-for="row in tariffs.rows" :key="row.id" :class="{ current: row.current }">
                <th scope="row">{{ row.name }}{{ row.current ? ", your tariff" : "" }}</th>
                <td class="cost">{{ grouped(Math.round(row.eur_per_year)) }}</td>
                <td>{{ row.unit_price_eur_per_kwh.toFixed(3) }}</td>
                <td>{{ row.standing_charge_eur_per_month.toFixed(2) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section class="ask-box" aria-labelledby="ask-heading">
        <h2 id="ask-heading">Ask the assistant</h2>
        <button v-for="question in questions" :key="question" type="button" :data-ask="question">{{ question }}</button>
        <p>It runs in your browser with your own AI key. No key yet? <a :href="example">See a recorded example</a>.</p>
      </section>
    </div>

    <div class="grid">
    <section id="reading" ref="readingCard" class="card" aria-labelledby="reading-heading">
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
      <h2 id="change-heading" ref="changeHeading" tabindex="-1">Change tariff</h2>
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
  </div>
</template>
