/**
 * Play prompts — rule 411.2 (a Limited choice is prompted only when a real choice remains).
 *
 * A Pending chain item (354.2) waits on exactly one prompt at a time: a 355 choice spec from
 * R2-effects (`play.choice`) or the objects paying a non-standard cost (`play.cost`,
 * `choose-cost`). The item's `process` records what the prompt answers.
 */
import type { ChainItem, Room } from "@rift/protocol";
import type { RulesStepContext } from "../types";
import { pushEvent } from "../types";
import type { ChoiceSpec } from "../effects/choices";
import { PLAY_PROMPT_REASONS } from "../prompts/play/reasons";
import type { CostObjectChoice } from "./cost-objects";
import type { OptionalCostOffer } from "./core";

/**
 * A prompt can be backed out of only while a card/activation process is Pending and no cost has
 * been paid yet (358.5 undo path; 350.1/355.15 mean there is no rule permission, this is a
 * product affordance limited to that window). Triggered items (`process.kind: "triggered"`,
 * 403/405) are never cancellable.
 */
function cancellableProcess(item: ChainItem): boolean {
  return (
    !!item.process &&
    (item.process.kind === "card" || item.process.kind === "activated") &&
    item.paid === undefined
  );
}

function cancellableField(item: ChainItem): { cancellable?: boolean } {
  return cancellableProcess(item) ? { cancellable: true } : {};
}

export function openChoicePrompt(room: Room, step: RulesStepContext, item: ChainItem, spec: ChoiceSpec): void {
  const rules = room.rules;
  if (!rules) return;
  rules.prompt = {
    id: step.host.nextId("prompt"),
    kind: spec.kind,
    playerId: item.controller,
    ...(spec.label ? { promptKey: spec.label } : {}),
    rule: spec.rule,
    sourceItemId: item.id,
    ...(item.sourceObjectId ? { sourceObjectId: item.sourceObjectId } : {}),
    options: spec.options.map((option) => ({ ...option })),
    min: spec.min,
    // "Up to N" with fewer legal options offers what exists; the bound shape follows `choiceMax`.
    max: Math.max(spec.min, Math.min(spec.max, spec.options.length)),
    ...cancellableField(item),
    data: {
      reason: PLAY_PROMPT_REASONS.choice,
      key: spec.key,
      targeted: spec.targeted,
      choiceMax: spec.max,
      // The board's strict aim/highlight layer reads the trigger's source card from the prompt.
      ...(item.sourceObjectId ? { sourceObjectId: item.sourceObjectId } : {}),
      ...(spec.data ? { spec: spec.data } : {}),
    },
  };
  if (item.process) item.process.awaiting = spec.key;
  pushEvent(step.events, { type: "prompt", playerId: item.controller, data: { kind: spec.kind, itemId: item.id, key: spec.key } });
}

/**
 * 355.1.a / 356.2.b.1: ask whether to pay one optional additional cost. The answer is recorded
 * by the `play.optional_cost` handler and the process of play continues (accept → add the cost
 * id, decline → mark `cost:<id> = false`), before payment (357).
 */
export function openOptionalCostPrompt(room: Room, step: RulesStepContext, item: ChainItem, offer: OptionalCostOffer): void {
  const rules = room.rules;
  if (!rules) return;
  const { spec, costText } = offer;
  const enterReady = spec.effect === "enter-ready";
  rules.prompt = {
    id: step.host.nextId("prompt"),
    kind: "yes-no",
    playerId: item.controller,
    promptKey: enterReady ? "rules.prompt.playOptionalCostEnterReady" : "rules.prompt.playOptionalCost",
    rule: spec.rule,
    sourceItemId: item.id,
    ...(item.sourceObjectId ? { sourceObjectId: item.sourceObjectId } : {}),
    options: [
      { id: "yes", label: "Yes" },
      { id: "no", label: "No" },
    ],
    min: 1,
    max: 1,
    ...cancellableField(item),
    data: {
      reason: PLAY_PROMPT_REASONS.optionalCost,
      optionalCostId: spec.id,
      label: spec.label ?? spec.id,
      costText,
      cardName: item.cardName ?? "",
      params: { cost: costText, card: item.cardName ?? "" },
    },
  };
  if (item.process) item.process.awaiting = `optional:${spec.id}`;
  pushEvent(step.events, {
    type: "prompt",
    playerId: item.controller,
    data: { kind: "yes-no", itemId: item.id, optionalCostId: spec.id },
  });
}

export function openCostPrompt(room: Room, step: RulesStepContext, item: ChainItem, choice: CostObjectChoice): void {
  const rules = room.rules;
  if (!rules) return;
  rules.prompt = {
    id: step.host.nextId("prompt"),
    kind: "choose-cost",
    playerId: item.controller,
    promptKey: `rules.prompt.cost.${choice.category}`,
    rule: choice.rule,
    sourceItemId: item.id,
    ...(item.sourceObjectId ? { sourceObjectId: item.sourceObjectId } : {}),
    options: choice.candidates.map((id) => ({ id, cardId: id, objectId: id })),
    min: choice.count,
    max: choice.count,
    ...cancellableField(item),
    data: { reason: PLAY_PROMPT_REASONS.cost, category: choice.category },
  };
  if (item.process) item.process.awaiting = `cost:${choice.category}`;
  pushEvent(step.events, { type: "prompt", playerId: item.controller, data: { kind: "choose-cost", itemId: item.id, category: choice.category } });
}
