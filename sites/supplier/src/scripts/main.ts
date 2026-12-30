import { startAssistant } from "@demo/agent-adapter";
import ActivityLog from "@demo/agent-adapter/ActivityLog.vue";
import { createApp, reactive } from "vue";
import PortalApp from "../components/PortalApp.vue";
import { Portal } from "../domain/portal";

// One reactive portal, shared by the page and the agents.
const portal = reactive(new Portal()) as Portal;
const root = document.querySelector<HTMLElement>("#portal")!;
createApp(PortalApp, { portal, example: `${import.meta.env.PUBLIC_INSTALLER_PAGE}#example` }).mount(root);
root.inert = false;
createApp(ActivityLog, { log: portal.log }).mount("#activity");

void startAssistant({
  greeting: "I can compare tariffs, explain your usage and bills, submit a meter reading and prepare a tariff change. Nothing is signed until you confirm it.",
  log: portal.log,
});
