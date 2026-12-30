import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";
import { declareAgentAction, NO_INPUT, PageActions, pageActions, type ActionDefinition, type ActionLogEntry, type RegisteredAction } from "../src";
import { useAgentAction } from "../src/vue";

const hello = (more: object = {}) =>
  ({ name: "say_hello", description: "Greets.", effect: "read", inputSchema: NO_INPUT, execute: () => ({ text: "hello" }), ...more }) as ActionDefinition;

function connected() {
  const page = new PageActions();
  const registered: RegisteredAction[] = [];
  const log: ActionLogEntry[] = [];
  const connect = () => page.connect({ register: (definition) => registered.push(definition) }, log);
  return { page, registered, log, connect };
}

describe("page actions", () => {
  it("reach the runtime whether they are declared before or after it starts", () => {
    const { page, registered, connect } = connected();
    page.add(hello());
    connect();
    page.add(hello({ name: "later" }));
    expect(registered.map((action) => action.name)).toEqual(["say_hello", "later"]);
    expect(registered[0]).not.toHaveProperty("confirm");
  });

  it("log a call that worked, one that failed and one that was refused", async () => {
    const { page, registered, log, connect } = connected();
    page.add(hello({ summary: () => "Said hello." }));
    page.add(hello({ name: "fails", execute: () => { throw new Error("no power"); } }));
    page.add(hello({ name: "refuses", execute: () => ({ ok: false, reason: "Closed today." }) }));
    connect();
    expect(await registered[0]!.execute({})).toEqual({ text: "hello" });
    await expect(registered[1]!.execute({})).rejects.toThrow("no power");
    await registered[2]!.execute({});
    expect(log.map((entry) => entry.summary)).toEqual(["Changed nothing: Closed today.", "Could not finish: no power", "Said hello."]);
  });

  it("stop working when their part of the page goes away, and work again when it returns", async () => {
    const { page, registered, connect } = connected();
    connect();
    const remove = page.add(hello());
    remove();
    await expect(registered[0]!.execute({})).rejects.toThrow("not available on this page");
    page.add(hello({ execute: () => "back" }));
    expect(await registered[0]!.execute({})).toBe("back");
    expect(registered).toHaveLength(1);
  });

  it("cannot share a name, or come back with another effect", () => {
    const { page, connect } = connected();
    connect();
    const remove = page.add(hello());
    expect(() => page.add(hello())).toThrow("Two parts");
    remove();
    expect(() => page.add(hello({ effect: "write" }))).toThrow("another description, effect or schema");
    expect(page.get("say_hello")).toBeUndefined();
  });
});

describe("useAgentAction", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("offers the action while the component is mounted", () => {
    vi.stubGlobal("window", {});
    const component = effectScope();
    component.run(() => useAgentAction(hello()));
    expect(pageActions.get("say_hello")).toBeDefined();
    component.stop();
    expect(pageActions.get("say_hello")).toBeUndefined();
  });
});

describe("the Astro build", () => {
  const out = mkdtempSync(path.join(tmpdir(), "adapter-example-"));
  const example = path.resolve(import.meta.dirname, "../example");
  const astro = path.resolve(import.meta.dirname, "../../../node_modules/astro/bin/astro.mjs");
  const read = (file: string) => JSON.parse(readFileSync(path.join(out, file), "utf8"));

  beforeAll(() => {
    execFileSync(process.execPath, [astro, "build", "--root", example, "--outDir", out], { env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" }, stdio: "pipe" });
  }, 60_000);
  afterAll(() => rmSync(out, { recursive: true, force: true }));

  it("publishes a component's actions with their schema and effect", () => {
    const { actions } = read("agent-actions.json");
    expect(actions.map((action: RegisteredAction) => [action.name, action.effect])).toEqual([["get_free_slots", "read"], ["book_slot", "irreversible"]]);
    expect(actions[1].inputSchema).toMatchObject({ required: ["slot"], properties: { slot: { type: "string" } } });
    expect(read("agent-manifest.json").actions.agentTools).toEqual(["get_free_slots", "book_slot"]);
  });

  it("gives each action to the agent that lists it", () => {
    const { tools } = read("bike_workshop.network.json");
    expect(tools.map((tool: { name: string }) => tool.name)).toEqual(["workshop_assistant", "website_get_free_slots", "website_book_slot"]);
  });

  it("refuses one name with two meanings", () => {
    const key = Symbol.for("agent-adapter.actions");
    const collected = new Map();
    vi.stubGlobal(key as unknown as string, collected);
    declareAgentAction(hello());
    declareAgentAction(hello());
    expect(() => declareAgentAction(hello({ effect: "write" }))).toThrow("declared twice");
    expect([...collected.keys()]).toEqual(["say_hello"]);
    vi.unstubAllGlobals();
  });
});
