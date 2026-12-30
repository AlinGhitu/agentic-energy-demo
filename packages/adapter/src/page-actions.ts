import { addToLog, plainCopy, summarize, type ActionDefinition, type ActionLogEntry, type ActionRegistry } from "./actions";

/** What the build publishes about an action. */
export type PublishedAction = Pick<ActionDefinition, "name" | "description" | "effect" | "inputSchema">;

const published = ({ name, description, effect, inputSchema }: ActionDefinition): PublishedAction =>
  ({ name, description, effect, inputSchema });

/** The actions the page offers now. Parts of the page add and remove their own. */
export class PageActions {
  #current = new Map<string, ActionDefinition>();
  #registered = new Map<string, string>();
  #registry?: ActionRegistry;
  #log: ActionLogEntry[] = [];

  /** Returns a function that takes the action away again. */
  add(definition: ActionDefinition): () => void {
    const { name } = definition;
    if (this.#current.has(name)) throw new Error(`Two parts of this page declare the action ${name}.`);
    this.#current.set(name, definition);
    try {
      this.#register(definition);
    } catch (error) {
      this.#current.delete(name);
      throw error;
    }
    return () => {
      if (this.#current.get(name) === definition) this.#current.delete(name);
    };
  }

  get(name: string): ActionDefinition | undefined {
    return this.#current.get(name);
  }

  /** Hand every action to the runtime, those added later too. Each call lands in the log. */
  connect(registry: ActionRegistry, log: ActionLogEntry[]): void {
    this.#registry = registry;
    this.#log = log;
    this.#registered.clear();
    for (const definition of this.#current.values()) this.#register(definition);
  }

  #register(definition: ActionDefinition): void {
    if (!this.#registry) return;
    const contract = published(definition);
    const text = JSON.stringify(contract);
    const known = this.#registered.get(definition.name);
    // The runtime takes each name once and has no way to replace it.
    if (known !== undefined) {
      if (known !== text) throw new Error(`The action ${definition.name} came back with another description, effect or schema.`);
      return;
    }
    this.#registry.register({ ...contract, execute: (args) => this.#run(definition.name, args) });
    this.#registered.set(definition.name, text);
  }

  async #run(name: string, args: unknown): Promise<unknown> {
    const definition = this.#current.get(name);
    if (!definition) throw new Error(`${name} is not available on this page right now.`);
    let result: unknown;
    try {
      result = plainCopy(await definition.execute(args));
      return result;
    } catch (error) {
      result = { error: error instanceof Error ? error.message : String(error) };
      throw error;
    } finally {
      addToLog(this.#log, {
        summary: summarize(definition, args, result),
        name,
        effect: definition.effect,
        args: plainCopy(args ?? {}),
        result,
      });
    }
  }
}

// Marked pure, so the bridge bundle, which has no page, leaves it out.
export const pageActions = /* @__PURE__ */ new PageActions();

/** The Astro integration puts a Map here for the build. See astro.mjs. */
const COLLECTOR = Symbol.for("agent-adapter.actions");

/**
 * Declare an action. In the browser it joins the page's actions. While Astro renders the
 * page at build, it goes to the published files.
 */
export function declareAgentAction(definition: ActionDefinition): () => void {
  if (typeof window !== "undefined") return pageActions.add(definition);
  const collected = (globalThis as Record<symbol, unknown>)[COLLECTOR] as Map<string, PublishedAction> | undefined;
  if (collected) {
    const action = published(definition);
    const known = collected.get(action.name);
    if (known && JSON.stringify(known) !== JSON.stringify(action)) {
      throw new Error(`The action ${action.name} is declared twice with different descriptions, effects or schemas.`);
    }
    collected.set(action.name, action);
  }
  return () => {};
}
