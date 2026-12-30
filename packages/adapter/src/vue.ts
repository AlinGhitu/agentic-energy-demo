import { onScopeDispose } from "vue";
import type { ActionDefinition } from "./actions";
import { declareAgentAction } from "./page-actions";

/**
 * Offer an action to the site's agents, from the component that owns it. The action stays
 * available while the component is mounted. The Astro build finds it when it renders the page.
 */
export function useAgentAction(definition: ActionDefinition): void {
  onScopeDispose(declareAgentAction(definition));
}
