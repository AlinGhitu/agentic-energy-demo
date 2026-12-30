import { startAssistant, type ActionLogEntry } from "@demo/agent-adapter";
import ActivityLog from "@demo/agent-adapter/ActivityLog.vue";
import { createApp, reactive } from "vue";
import RepairSlots from "../components/RepairSlots.vue";

const log = reactive<ActionLogEntry[]>([]);
createApp(RepairSlots).mount("#slots");
createApp(ActivityLog, { log }).mount("#activity");
void startAssistant({ greeting: "I can find a free repair slot and book it.", log });
