export type Effect = "read" | "write" | "irreversible";

export interface DialogWords {
  title: string;
  sentence: string;
  confirm: string;
  decline: string;
}

/** The page's own read-only check: readable rows for the dialog, or why it cannot be done. */
export type Review = { ok: true; rows: Record<string, string> } | Refusal;

export interface Confirmation extends DialogWords {
  review: (args: any) => Review;
}

interface ActionBase {
  name: string;
  /** Tells the agents what the action does and when to call it. */
  description: string;
  /** A JSON Schema object. The runtime checks the arguments against it before execute. */
  inputSchema: Record<string, unknown>;
  execute: (args: any) => unknown;
  /** One sentence for the visitor's log, from a call that worked. */
  summary?: (args: any, result: any) => string;
}

/** The site fixes each effect. An irreversible action cannot be declared without its dialog. */
export type ActionDefinition = ActionBase &
  ({ effect: "read" | "write" } | { effect: "irreversible"; confirm: Confirmation });

/** What the runtime takes. The last two fields are for the bridge, which other sites call. */
export interface RegisteredAction extends Omit<ActionBase, "summary"> {
  effect: Effect;
  availability?: "bridge";
  callerOrigins?: string[];
}

export interface ActionRegistry {
  register(definition: RegisteredAction): void;
}

export interface ActionLogEntry {
  id: number;
  time: string;
  /** What happened, in one sentence for the visitor. */
  summary: string;
  name: string;
  /** Not set for a request to a partner site, which is no action of this page. */
  effect?: Effect;
  args: unknown;
  result: unknown;
}

/** A business refusal. The site changed nothing, and the agent gets the reason. */
export interface Refusal {
  ok: false;
  reason: string;
  field?: string;
}

export function refuse(reason: string, field?: string): Refusal {
  return field ? { ok: false, reason, field } : { ok: false, reason };
}

export const NO_INPUT = { type: "object", properties: {}, additionalProperties: false };

/** Newest first. */
export function addToLog(log: ActionLogEntry[], entry: Omit<ActionLogEntry, "id" | "time">): void {
  log.unshift({ id: (log[0]?.id ?? 0) + 1, time: new Date().toLocaleTimeString("en-GB"), ...entry });
}

export function summarize(definition: ActionDefinition, args: unknown, result: unknown): string {
  const outcome = result as { ok?: boolean; reason?: string; error?: string } | null;
  if (outcome?.error !== undefined) return `Could not finish: ${outcome.error}`;
  if (outcome?.ok === false) return `Changed nothing: ${outcome.reason}`;
  return definition.summary?.(args, result) ?? definition.name;
}

/** Return plain JSON, so no caller can reach the page's live state. */
export function plainCopy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
