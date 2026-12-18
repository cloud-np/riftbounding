/**
 * Right-click / Escape cancellation for an unpaid pending play (product affordance).
 *
 * The rules-side `rules_cancel` reuses the 358.5 undo: the card returns to the exact zone/index
 * it came from and no cost is paid. Only prompts the engine marked `cancellable` (a Pending card
 * play or activation before payment) may be withdrawn; forced decisions only clear local state.
 */
import type { Prompt, RulesCancelIntent } from "@rift/protocol";

export function promptIsCancellable(prompt: Prompt | null | undefined): boolean {
  return prompt?.cancellable === true;
}

export function promptCancelIntent(prompt: Prompt): RulesCancelIntent {
  return { type: "rules_cancel", promptId: prompt.id };
}
