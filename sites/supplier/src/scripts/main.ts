import ActivityLog from "@demo/core/ActivityLog.vue";
import { registerLogged, startAssistant } from "@demo/core";
import { createApp, reactive } from "vue";
import PortalApp from "../components/PortalApp.vue";
import { SUMMARIES, supplierActions } from "../domain/actions";
import { SIGN_DIALOG } from "../domain/dialogs";
import { Portal } from "../domain/portal";

// One reactive portal, shared by the page and the agents.
const portal = reactive(new Portal()) as Portal;
const root = document.querySelector<HTMLElement>("#portal")!;
createApp(PortalApp, { portal, example: `${import.meta.env.PUBLIC_INSTALLER_PAGE}#example` }).mount(root);
root.inert = false;
createApp(ActivityLog, { log: portal.log }).mount("#activity");

void startAssistant({
  greeting: "I can compare tariffs, explain your usage and bills, submit a meter reading and prepare a tariff change. Nothing is signed until you confirm it.",
  registerActions: (registry) => registerLogged(registry, supplierActions(portal), portal.log, SUMMARIES),
  log: portal.log,
  dialogs: { submit_tariff_change: SIGN_DIALOG },
  reviewDetails: (_action, args) => {
    const check = portal.checkTariffChange(String(args.draft_id));
    return check.ok ? { rows: check.rows } : { refusal: check.reason };
  },
});
