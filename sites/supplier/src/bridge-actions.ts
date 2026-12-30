// Loaded by the action bridge in a hidden frame when another site's agent calls this one.
// It has no page, so it starts from fresh demo data.
import type { ActionRegistry } from "@demo/core";
import { SHARE_ANNUAL_USAGE } from "./domain/actions";
import { Portal } from "./domain/portal";

// Set by scripts/build-site.mjs: the exact origins that may read annual usage.
declare const __CALLER_ORIGINS__: string[];

export function registerActions(actions: ActionRegistry): void {
  actions.register({
    ...SHARE_ANNUAL_USAGE,
    availability: "bridge",
    callerOrigins: __CALLER_ORIGINS__,
    execute: () => new Portal().shareAnnualUsage(),
  });
}
