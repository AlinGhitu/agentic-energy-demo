<script setup lang="ts">
import { nextTick, reactive, ref, watch } from "vue";
import { openDialog, type Refusal } from "@demo/agent-adapter";
import { useAgentAction } from "@demo/agent-adapter/vue";
import { grouped, shortDate } from "@demo/core";
import { installerActions, SURVEY_DIALOG } from "../domain/actions";
import { EXAMPLE_KWH, type Installer } from "../domain/installer";

const { installer } = defineProps<{ installer: Installer }>();
installerActions(installer).forEach(useAgentAction);
const annualKwh = ref(EXAMPLE_KWH);
const survey = reactive({ preferred_date: "", contact_label: "" });
const sizeError = ref<Refusal | null>(null);
const surveyError = ref<Refusal | null>(null);
const booked = ref<HTMLElement>();
const { earliest_survey, latest_survey } = installer.info();

// The assistant can fill in this card too.
watch(
  () => installer.estimate,
  (estimate) => {
    if (!estimate) return;
    annualKwh.value = estimate.annual_kwh;
    sizeError.value = null;
  },
);

function estimate() {
  const result = installer.showEstimate({ annual_kwh: annualKwh.value }, "page");
  sizeError.value = "reason" in result ? result : null;
  if (sizeError.value) installer.estimate = null;
}
async function book() {
  const check = installer.checkSurvey(survey);
  surveyError.value = check.ok ? null : check;
  if (check.ok && (await openDialog(SURVEY_DIALOG, check.rows))) {
    installer.requestSiteSurvey({ ...survey });
    // The form is gone, so put the focus on what replaced it.
    await nextTick();
    booked.value?.focus();
  }
}
</script>

<template>
  <div class="grid">
    <section id="size" class="card" aria-labelledby="size-heading">
      <h2 id="size-heading">Rough system size</h2>
      <form @submit.prevent="estimate">
        <label for="annual-kwh">Yearly usage in kWh</label>
        <input id="annual-kwh" v-model.number="annualKwh" type="number" min="1" required :aria-invalid="!!sizeError" :aria-describedby="sizeError ? 'size-error' : undefined" />
        <button>Estimate size</button>
      </form>
      <p id="size-error" class="error" role="alert">{{ sizeError?.reason }}</p>
      <div v-if="installer.estimate" role="status" class="estimate">
        <p><strong>{{ installer.estimate.kwp_from }} to {{ installer.estimate.kwp_to }} kWp</strong>, about {{ installer.estimate.panels_from }} to {{ installer.estimate.panels_to }} panels. <a href="#roof">See them on the roof</a></p>
        <p>For {{ grouped(installer.estimate.annual_kwh) }} kWh a year<template v-if="installer.estimateFrom === 'assistant'">, filled in by the assistant from your conversation</template>.</p>
        <p>{{ installer.estimate.disclaimer }}</p>
      </div>
    </section>

    <section id="survey" class="card" aria-labelledby="survey-heading">
      <h2 id="survey-heading">Site survey</h2>
      <p v-if="installer.survey" ref="booked" tabindex="-1" data-testid="booked-survey">Survey booked for {{ shortDate(installer.survey.preferred_date) }} ({{ installer.survey.contact_label }}).</p>
      <form v-else @submit.prevent="book">
        <label for="survey-date">Survey date</label>
        <input id="survey-date" v-model="survey.preferred_date" type="date" :min="earliest_survey" :max="latest_survey" required :aria-invalid="surveyError?.field === 'preferred_date'" :aria-describedby="surveyError?.field === 'preferred_date' ? 'survey-date-hint survey-error' : 'survey-date-hint'" />
        <p id="survey-date-hint" class="hint">Monday to Friday, {{ shortDate(earliest_survey) }} to {{ shortDate(latest_survey) }}</p>
        <label for="survey-label">Name for this visit</label>
        <input id="survey-label" v-model="survey.contact_label" maxlength="60" required :aria-invalid="surveyError?.field === 'contact_label'" :aria-describedby="surveyError?.field === 'contact_label' ? 'survey-label-hint survey-error' : 'survey-label-hint'" />
        <p id="survey-label-hint" class="hint">For example, Blue house. Don’t enter an address.</p>
        <button>Book survey</button>
      </form>
      <p id="survey-error" class="error" role="alert">{{ surveyError?.reason }}</p>
    </section>
  </div>
</template>

<style>
.estimate { margin-top: 20px; }
/* The link from the top of the page lands here, with the card's heading in view. */
#annual-kwh { scroll-margin-top: 140px; }
</style>
