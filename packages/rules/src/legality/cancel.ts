/**
 * `rules_cancel` verdict — right-click/Escape backs out of an unpaid pending play.
 *
 * There is no rule that lets a player voluntarily abandon a play: 350.1 says a card is Played
 * only when its process finishes, 354.2 keeps it Pending on the Chain, and 355.15 forbids
 * changing choices after step 2. This intent is therefore a **product affordance** limited to
 * the Pending, pre-payment window, and it reuses the 358.5 undo (`cancelPendingItem`).
 *
 * Shared by the write path (`intents/cancel.ts`) and `explainIllegal` so both agree.
 */
import type { Room, Verdict } from "@rift/protocol";
import type { RulesHost } from "../host";
import { fail } from "../types";
import { PLAY_PROMPT_REASONS } from "../prompts/play/reasons";

const CANCELLABLE_REASONS: ReadonlySet<string> = new Set([
  PLAY_PROMPT_REASONS.choice,
  PLAY_PROMPT_REASONS.optionalCost,
  PLAY_PROMPT_REASONS.cost,
]);

export function cancelIntentVerdict(
  room: Room,
  playerId: string,
  promptId: string,
  host: RulesHost,
): Verdict {
  const rules = room.rules;
  if (!rules) return fail("rules_require_strict", "contract:§1");
  if (!host.activePlayerIds(room).includes(playerId)) {
    return fail("illegal_action", "651.3", "player is not in the game");
  }
  const prompt = rules.prompt;
  if (!prompt || prompt.id !== promptId) {
    // 312.1.b.1: while a prompt is pending it is the current decision; an answered or replaced
    // prompt id no longer matches, and the original prompt is gone.
    return fail("no_pending_prompt", "411.2", "no prompt with that id is pending");
  }
  if (prompt.playerId !== playerId) {
    // The prompt names the player instructed to act (411.2 Limited Actions); only that player
    // owns the decision and may withdraw it.
    return fail("illegal_action", "411.2", "only the prompted player may cancel");
  }
  const sourceItemId = prompt.sourceItemId;
  const item = sourceItemId ? rules.chain.find((entry) => entry.id === sourceItemId) : undefined;
  if (!item) {
    return fail("no_pending_prompt", "411.2", "the prompt's chain item is no longer on the chain");
  }
  if (item.status !== "pending") {
    // 350.1 / 352.2: once the item is Finalized the card has been Played.
    return fail("illegal_action", "350.1", "the play is already finalized");
  }
  if (item.controller !== playerId) {
    return fail("illegal_action", "411.2", "only the item's controller may cancel");
  }
  const process = item.process;
  if (!process || (process.kind !== "card" && process.kind !== "activated")) {
    // 403/405: triggered abilities and effect resolutions are decisions, not plays to withdraw.
    return fail("illegal_action", "411.2", "this decision cannot be cancelled");
  }
  if (item.paid !== undefined) {
    // 357: costs have been paid; the 358.5 undo no longer describes the state.
    return fail("illegal_action", "357", "costs have already been paid");
  }
  const reason = prompt.data?.reason;
  if (typeof reason !== "string" || !CANCELLABLE_REASONS.has(reason)) {
    return fail("illegal_action", "411.2", "only a play choice before payment can be cancelled");
  }
  return { ok: true };
}
