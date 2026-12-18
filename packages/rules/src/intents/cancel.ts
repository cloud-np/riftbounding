/**
 * `rules_cancel` — back out of a Pending play/activation before payment.
 *
 * Product affordance, not a rule permission (350.1, 352, 354.2, 355.15, 358.5): the player who
 * owns the prompt may withdraw the card/ability while it is still Pending and nothing has been
 * paid. The handler clears the prompt and reuses the 358.5 undo path (`cancelPendingItem`), which
 * returns the card to its exact zone/index (facedown restored) and restores Priority/Focus/passes.
 */
import { fail } from "../types";
import { cancelIntentVerdict } from "../legality/cancel";
import { cancelPendingItem } from "../play/process";
import type { IntentContext, IntentResult } from "./context";

export function handleCancel(context: IntentContext): IntentResult {
  const { room, actorId, step } = context;
  if (context.intent.type !== "rules_cancel") return fail("unknown_intent", "contract:§5");
  const verdict = cancelIntentVerdict(room, actorId, context.intent.promptId, step.host);
  if (!verdict.ok) return verdict;
  const rules = room.rules;
  const prompt = rules?.prompt;
  if (!rules || !prompt) return fail("no_pending_prompt", "411.2");
  const item = rules.chain.find((entry) => entry.id === prompt.sourceItemId);
  if (!item) return fail("no_pending_prompt", "411.2");

  // 411.2: the prompt is answered by withdrawing it; cancelPendingItem does not touch it.
  rules.prompt = null;
  cancelPendingItem(room, step, item, {
    // The 358.5 undo records the reason; a player cancellation is not a failed legality check.
    ok: false,
    code: "illegal_action",
    rule: "358.5",
    detail: "cancelled by the player",
  });
  return { ok: true };
}
