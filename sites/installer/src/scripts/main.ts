import { startAssistant } from "@demo/agent-adapter";
import ActivityLog from "@demo/agent-adapter/ActivityLog.vue";
import { createApp, reactive } from "vue";
import InstallerApp from "../components/InstallerApp.vue";
import RoofDrawing from "../components/RoofDrawing.vue";
import { Installer } from "../domain/installer";

const installer = reactive(new Installer(import.meta.env.PUBLIC_SUPPLIER_PAGE)) as Installer;
const root = document.querySelector<HTMLElement>("#installer")!;
createApp(InstallerApp, { installer }).mount(root);
root.inert = false;
createApp(RoofDrawing, { installer }).mount("#roof");
createApp(ActivityLog, { log: installer.log }).mount("#activity");

void startAssistant({
  greeting: "I can estimate a solar system size and book a site survey. If you agree, I’ll ask your energy supplier for one number: your yearly usage in kWh.",
  log: installer.log,
});
