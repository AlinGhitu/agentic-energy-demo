import "@demo/core/base.css";
import "@demo/core/assistant.css";
import { registerLogged, startAssistant } from "@demo/core";
import { createApp, reactive } from "vue";
import PortalApp from "../components/PortalApp.vue";
import { supplierActions } from "../domain/actions";
import { SIGN_DIALOG } from "../domain/dialogs";
import { Portal } from "../domain/portal";

// One reactive portal, shared by the page and the agents.
const portal = reactive(new Portal()) as Portal;
createApp(PortalApp, { portal }).mount("#portal");

void startAssistant({
  greeting: "I can compare tariffs, explain your usage and bills, submit a meter reading and prepare a tariff change. You sign anything final yourself.",
  registerActions: (registry) => registerLogged(registry, supplierActions(portal), portal.log),
  dialogs: { submit_tariff_change: SIGN_DIALOG },
  reviewDetails: (_action, args) => {
    const check = portal.checkTariffChange(String(args.draft_id));
    return check.ok ? { rows: check.rows } : { refusal: check.reason };
  },
});
