import "@demo/core/base.css";
import "@demo/core/assistant.css";
import { registerLogged, startAssistant } from "@demo/core";
import { createApp, reactive } from "vue";
import InstallerApp from "../components/InstallerApp.vue";
import { installerActions, SURVEY_DIALOG } from "../domain/actions";
import { Installer } from "../domain/installer";

const installer = reactive(new Installer(import.meta.env.PUBLIC_SUPPLIER_PAGE)) as Installer;
createApp(InstallerApp, { installer }).mount("#installer");

void startAssistant({
  greeting: "I can estimate a solar system size and book a site survey. If you agree, I can ask your energy supplier for your yearly usage, and nothing else.",
  registerActions: (registry) => registerLogged(registry, installerActions(installer), installer.log),
  dialogs: { request_site_survey: SURVEY_DIALOG },
  reviewDetails: (_action, args) => {
    const check = installer.checkSurvey({ preferred_date: String(args.preferred_date), contact_label: String(args.contact_label) });
    return check.ok ? { rows: check.rows } : { refusal: check.reason };
  },
});
