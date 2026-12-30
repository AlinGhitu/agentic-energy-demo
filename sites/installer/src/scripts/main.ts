import ActivityLog from "@demo/core/ActivityLog.vue";
import { registerLogged, startAssistant } from "@demo/core";
import { createApp, reactive } from "vue";
import InstallerApp from "../components/InstallerApp.vue";
import RoofDrawing from "../components/RoofDrawing.vue";
import { installerActions, SUMMARIES, SURVEY_DIALOG } from "../domain/actions";
import { Installer } from "../domain/installer";

const installer = reactive(new Installer(import.meta.env.PUBLIC_SUPPLIER_PAGE)) as Installer;
const root = document.querySelector<HTMLElement>("#installer")!;
createApp(InstallerApp, { installer }).mount(root);
root.inert = false;
createApp(RoofDrawing, { installer }).mount("#roof");
createApp(ActivityLog, { log: installer.log }).mount("#activity");

void startAssistant({
  greeting: "I can estimate a solar system size and book a site survey. If you agree, I’ll ask your energy supplier for one number: your yearly usage in kWh.",
  registerActions: (registry) => registerLogged(registry, installerActions(installer), installer.log, SUMMARIES),
  log: installer.log,
  dialogs: { request_site_survey: SURVEY_DIALOG },
  reviewDetails: (_action, args) => {
    const check = installer.checkSurvey({ preferred_date: String(args.preferred_date), contact_label: String(args.contact_label) });
    return check.ok ? { rows: check.rows } : { refusal: check.reason };
  },
});
