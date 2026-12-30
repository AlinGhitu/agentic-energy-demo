// Mounts the reference browser runtime. Adapted from templates/site.js of the
// agentify-website skill (Apache-2.0, see vendor/agentify-website/LICENSE).
import { addToLog, type ActionLogEntry, type ActionRegistry, type Effect } from "./actions";

export interface DialogWords {
  title: string;
  sentence: string;
  confirm: string;
  decline: string;
}

export interface ReviewItem {
  action: string;
  origin: string;
  effect: Effect;
  arguments: Record<string, unknown>;
}

export type ReviewDetails = { refusal: string } | { rows: Record<string, string> };

export interface AssistantOptions {
  greeting: string;
  registerActions: (registry: ActionRegistry) => void;
  dialogs: Record<string, DialogWords>;
  /** The page's own read-only check for an irreversible action, as readable rows. */
  reviewDetails: (action: string, args: Record<string, unknown>) => ReviewDetails;
  /** The page's log. Requests to partner sites are added to it. */
  log: ActionLogEntry[];
}

interface PartnerRequest {
  peerLabel: string;
  peerOrigin: string;
  requestText?: string;
}

interface Engine {
  mockLLM?: boolean;
  publisherFundedLLM?: boolean;
  byokKey?: string;
  onActionConfirm: (items: ReviewItem[]) => Promise<boolean>;
  onConsent: (info: PartnerRequest) => Promise<string>;
  requestConsent: (info: PartnerRequest, composition?: unknown) => Promise<string>;
}

/** public/site-actions.js, which the runtime imports, hands its registry to this hook. */
export const ACTIONS_HOOK = "__demoRegisterActions";

/**
 * Put an example question in the chat box, without sending it. Until the chat is there, a
 * link still goes to its own address.
 */
function offerQuestions(): void {
  document.addEventListener("click", (event) => {
    const source = (event.target as Element).closest<HTMLElement>("[data-ask]");
    const input = document.querySelector<HTMLInputElement>("#ns-input");
    if (!source) return;
    if (!input) {
      document.querySelector("#assistant")?.scrollIntoView();
      return;
    }
    event.preventDefault();
    input.value = source.dataset.ask!;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus({ preventScroll: true });
    input.scrollIntoView({ block: "center" });
  });
}

/** The developer view opens below the chat, often out of sight, so bring it into view. */
function showDeveloperView(): void {
  document.addEventListener("click", (event) => {
    if (!(event.target as Element).closest("#agent-app .ns-devtoggle")) return;
    // The runtime's handler on the button has already run.
    document.querySelector('#agent-app[data-dev="true"] .ns-dev')?.scrollIntoView({ block: "nearest" });
  });
}

export async function startAssistant(options: AssistantOptions): Promise<void> {
  offerQuestions();
  showDeveloperView();
  const status = document.querySelector<HTMLElement>("#assistant-status")!;
  (globalThis as Record<string, unknown>)[ACTIONS_HOOK] = options.registerActions;
  const base = new URL("/", location.href).href;
  try {
    // The runtime is served unchanged next to the page, so it must stay out of the bundle.
    const runtimeUrl = new URL("runtime/index.js", base).href;
    const { boot } = await import(/* @vite-ignore */ runtimeUrl);
    const { engine } = (await boot("#agent-app", {
      originUrl: base,
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href,
    })) as { engine: Engine };
    const runtimeReview = engine.onActionConfirm;
    engine.onActionConfirm = (items) => review(items, options, runtimeReview);
    const runtimeConsent = engine.onConsent;
    engine.onConsent = async (info) => {
      const answer = runtimeConsent(info);
      focusConsentCard();
      const decision = await answer;
      keepFocusInChat();
      return decision;
    };
    // This also sees the requests that "Always allow" lets through without a card.
    const runtimeRequest = engine.requestConsent.bind(engine);
    engine.requestConsent = async (info, composition) => {
      const decision = await runtimeRequest(info, composition);
      logPartnerRequest(options.log, info, decision);
      return decision;
    };
    const messages = document.querySelector<HTMLElement>("#ns-msgs");
    messages?.setAttribute("role", "log");
    messages?.setAttribute("aria-live", "polite");
    messages?.setAttribute("aria-label", "Conversation");
    const needsKey =
      !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
    status.textContent = needsKey
      ? "To use the assistant, add your AI provider key in the settings below."
      : "The assistant is ready.";
    const first = messages?.querySelector(".ns-msg.bot");
    if (first) first.textContent = options.greeting;
    // The runtime repeats the status line's instruction here. Other hints, such as a failed
    // sign-in, stay.
    const hint = document.querySelector("#ns-profile-hint");
    if (needsKey && hint?.textContent?.startsWith("To start,")) hint.textContent = "";
  } catch (error) {
    status.textContent = "The assistant could not load. You can still use the page directly.";
    console.error("Assistant startup failed", error);
  }
}

function logPartnerRequest(log: ActionLogEntry[], info: PartnerRequest, decision: string): void {
  const allowed = decision === "allow";
  const question = info.requestText ? `: “${info.requestText}”` : ".";
  addToLog(log, {
    summary: allowed
      ? `Asked ${info.peerLabel}, with your permission${question}`
      : `Sent nothing to ${info.peerLabel}, because you declined.`,
    name: "partner request",
    args: { site: info.peerOrigin, request: info.requestText ?? "" },
    result: { decision },
  });
}

async function review(
  items: ReviewItem[],
  options: AssistantOptions,
  runtimeReview: Engine["onActionConfirm"],
): Promise<boolean> {
  const own = (item: ReviewItem) =>
    item.origin === location.origin && Object.hasOwn(options.dialogs, item.action);
  // A bundle would skip this page's own check and details, so nothing in it runs.
  if (items.length > 1 && items.some(own)) {
    throw new Error("Nothing ran. This action needs its own confirmation, so ask for it on its own.");
  }
  const item = items[0];
  if (!item || !own(item)) return runtimeReview(items);
  const details = options.reviewDetails(item.action, item.arguments);
  // A dialog would offer a button that cannot work. The agent gets the reason instead.
  if ("refusal" in details) throw new Error(details.refusal);
  const confirmed = await openDialog(options.dialogs[item.action]!, details.rows, item);
  keepFocusInChat();
  return confirmed;
}

/** Ask the visitor to confirm. The page's own buttons use this dialog too. */
export function openDialog(
  words: DialogWords,
  rows: Record<string, string>,
  item?: ReviewItem,
): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const heading = element("h2", words.title);
    heading.id = "assistant-review-title";
    // Focus starts on the heading, so a stray Enter confirms nothing.
    heading.tabIndex = -1;
    heading.autofocus = true;
    const list = document.createElement("dl");
    for (const [label, value] of Object.entries(rows)) {
      list.append(element("dt", label), element("dd", value));
    }
    dialog.append(heading, element("p", words.sentence), list);
    if (item) {
      const technical = document.createElement("details");
      technical.append(
        element("summary", "Technical details"),
        element("pre", `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`),
      );
      dialog.append(technical);
    }
    const confirm = element("button", words.confirm);
    confirm.addEventListener("click", () => dialog.close("confirm"));
    const decline = element("button", words.decline);
    decline.className = "assistant-decline";
    decline.addEventListener("click", () => dialog.close("decline"));
    // Escape closes the dialog too, without "confirm".
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "confirm");
    });
    dialog.append(confirm, decline);
    document.body.append(dialog);
    dialog.showModal();
  });
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function focusConsentCard(): void {
  const card = [...document.querySelectorAll<HTMLElement>("#ns-msgs .ns-consent")].at(-1);
  const title = card?.querySelector<HTMLElement>(".ns-consent-title");
  if (!card || !title) return;
  card.setAttribute("role", "group");
  card.setAttribute("aria-label", title.textContent ?? "");
  const active = document.activeElement;
  if (active && active !== document.body && !active.closest("#agent-app")) return;
  title.tabIndex = -1;
  title.focus();
  // Focus alone can leave the card's buttons below the edge of the screen.
  card.scrollIntoView({ block: "nearest" });
}

function keepFocusInChat(): void {
  if (!document.activeElement || document.activeElement === document.body) {
    document.querySelector<HTMLElement>("#ns-input")?.focus();
  }
}
