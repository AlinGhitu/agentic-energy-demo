<script setup lang="ts">
import { reactive, ref } from "vue";
import { openDialog } from "@demo/core";
import { SURVEY_DIALOG } from "../domain/actions";
import type { Installer } from "../domain/installer";

const { installer } = defineProps<{ installer: Installer }>();
const annualKwh = ref(3500);
const survey = reactive({ preferred_date: "", contact_label: "" });
const sizeError = ref("");
const surveyError = ref("");
const { earliest_survey, latest_survey } = installer.info();

function estimate() {
  const result = installer.estimateSystemSize({ annual_kwh: annualKwh.value });
  sizeError.value = "reason" in result ? result.reason : "";
  installer.estimate = "reason" in result ? null : result;
}
async function book() {
  const check = installer.checkSurvey(survey);
  surveyError.value = check.ok ? "" : check.reason;
  if (check.ok && (await openDialog(SURVEY_DIALOG, check.rows))) installer.requestSiteSurvey({ ...survey });
}
</script>

<template>
  <div class="grid">
    <section class="card" aria-labelledby="size-heading">
      <h2 id="size-heading">Rough system size</h2>
      <form @submit.prevent="estimate">
        <label for="annual-kwh">Yearly usage in kWh</label>
        <input id="annual-kwh" v-model.number="annualKwh" type="number" min="1" required />
        <button>Estimate size</button>
      </form>
      <p class="error" role="alert">{{ sizeError }}</p>
      <div v-if="installer.estimate" role="status">
        <p><strong>{{ installer.estimate.kwp_from }} to {{ installer.estimate.kwp_to }} kWp</strong>, about {{ installer.estimate.panels_from }} to {{ installer.estimate.panels_to }} panels.</p>
        <p>{{ installer.estimate.disclaimer }}</p>
      </div>
    </section>

    <section class="card" aria-labelledby="survey-heading">
      <h2 id="survey-heading">Site survey</h2>
      <p v-if="installer.survey" data-testid="booked-survey">Survey booked for {{ installer.survey.preferred_date }} ({{ installer.survey.contact_label }}).</p>
      <form v-else @submit.prevent="book">
        <label for="survey-date">Preferred weekday</label>
        <input id="survey-date" v-model="survey.preferred_date" type="date" :min="earliest_survey" :max="latest_survey" required />
        <label for="survey-label">Label for the visit, not an address</label>
        <input id="survey-label" v-model="survey.contact_label" maxlength="60" required />
        <button>Book survey</button>
      </form>
      <p class="error" role="alert">{{ surveyError }}</p>
    </section>

    <section class="card wide log" aria-labelledby="log-heading">
      <h2 id="log-heading">What the assistant did</h2>
      <p v-if="!installer.log.length">Nothing yet. Every action it runs on this page appears here.</p>
      <details v-for="entry in installer.log" :key="entry.id" data-testid="log-entry">
        <summary>{{ entry.time }} {{ entry.name }} ({{ entry.effect }})</summary>
        <pre>Arguments: {{ JSON.stringify(entry.args) }}</pre>
        <pre>Result: {{ JSON.stringify(entry.result, null, 1) }}</pre>
      </details>
    </section>
  </div>
</template>
