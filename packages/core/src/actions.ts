export type Effect = "read" | "write" | "irreversible";

export interface ActionDefinition {
  name: string;
  description: string;
  effect: Effect;
  inputSchema: Record<string, unknown>;
  availability?: "bridge";
  callerOrigins?: string[];
  // The runtime checks the arguments against inputSchema before it calls this.
  execute: (args: any) => unknown;
}

export interface ActionRegistry {
  register(definition: ActionDefinition): void;
}

export interface ActionLogEntry {
  id: number;
  time: string;
  name: string;
  effect: Effect;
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

/** Return plain JSON, so no caller can reach the page's live state. */
export function plainCopy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Register actions so that each call also lands in the page's visible log.
 * The definitions stay the single source of truth for names, schemas and effects.
 */
export function registerLogged(
  registry: ActionRegistry,
  definitions: ActionDefinition[],
  log: ActionLogEntry[],
): void {
  for (const definition of definitions) {
    registry.register({
      ...definition,
      execute: async (args: unknown) => {
        let result: unknown;
        try {
          result = plainCopy(await definition.execute(args));
          return result;
        } catch (error) {
          result = { error: error instanceof Error ? error.message : String(error) };
          throw error;
        } finally {
          log.unshift({
            id: (log[0]?.id ?? 0) + 1,
            time: new Date().toLocaleTimeString("en-GB"),
            name: definition.name,
            effect: definition.effect,
            args: plainCopy(args ?? {}),
            result,
          });
        }
      },
    });
  }
}
