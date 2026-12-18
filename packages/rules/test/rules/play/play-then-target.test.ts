/**
 * Play-first, then target (355.7 / 411.2) — the engine path the board's new spell flow uses.
 *
 * A spell played without a target moves to the Chain as Pending, nothing is paid, and the engine
 * opens the target prompt. The prompt is cancellable (358.5 product affordance) until the target
 * answer completes the play; multi-target spells bind every chosen target in one answer.
 */
import { describe, expect, it } from "vitest";

import type { Prompt } from "@rift/protocol";

import { placeUnit } from "../combat/helpers";
import { scenario } from "../../scenarios/dsl";

function promptOf(s: ReturnType<typeof scenario>): Prompt {
  const prompt = s.room.rules?.prompt;
  if (!prompt) throw new Error("expected a pending prompt");
  return prompt;
}

describe("play first, then choose targets [R355.7][R355.8][R411.2]", () => {
  it("plays a targeted spell with no target, opens the prompt, and pays only after the answer", () => {
    const s = scenario({ p1: { hand: ["Gust"], energy: 2 } });
    const target = placeUnit(s, "p2", "Treasure Hunter", "battlefieldA", "gust-target-a");
    placeUnit(s, "p2", "Treasure Hunter", "battlefieldA", "gust-target-b");
    const spell = s.handCard("p1", "Gust")!;

    // The board gesture is a bare `rules_play` (drop anywhere / Play action / double-click).
    s.as("p1").play("Gust").expectOk();

    const prompt = promptOf(s);
    expect(prompt.kind).toBe("choose-target");
    expect(prompt.cancellable).toBe(true);
    expect(prompt.sourceItemId).toBe(s.room.rules!.chain[0]!.id);
    expect(prompt.options?.some((option) => option.objectId === target.id || option.id === target.id)).toBe(true);
    const item = s.room.rules!.chain[0]!;
    expect(item.status).toBe("pending");
    expect(item.cardSnapshot?.id).toBe(spell.id);
    expect(item.paid).toBeUndefined();
    expect(s.room.rules!.pools.p1).toEqual({ energy: 2, power: {} });

    s.as("p1").choose({ optionIds: [target.id] }).expectOk();

    expect(s.room.rules?.prompt).toBe(null);
    expect(s.room.rules!.chain.at(-1)?.status).toBe("finalized");
    expect(s.room.rules!.pools.p1).toEqual({ energy: 1, power: {} });

    // Let the finalized spell resolve: Gust returns the unit to its owner's hand.
    for (let step = 0; step < 8 && s.room.rules!.chain.length > 0; step += 1) {
      const actor = s.room.rules!.priority;
      if (!actor) break;
      s.as(actor).pass().expectOk();
    }
    expect(s.room.rules!.chain).toEqual([]);
    expect(s.handCard("p2", "Treasure Hunter")?.id).toBe(target.id);
  });

  it("cancels the target prompt: card back in hand, no cost paid, item removed (358.5)", () => {
    const s = scenario({ p1: { hand: ["Gust"], energy: 2 } });
    const target = placeUnit(s, "p2", "Treasure Hunter", "battlefieldA", "cancel-target-a");
    placeUnit(s, "p2", "Treasure Hunter", "battlefieldA", "cancel-target-b");
    const handBefore = s.room.players[0]!.board!.hand.map((card) => card.id);

    s.as("p1").play("Gust").expectOk();
    const prompt = promptOf(s);
    expect(prompt.cancellable).toBe(true);

    s.as("p1").apply({ type: "rules_cancel", promptId: prompt.id }).expectOk();

    expect(s.room.rules?.prompt).toBe(null);
    expect(s.room.rules!.chain).toEqual([]);
    expect(s.room.players[0]!.board!.hand.map((card) => card.id)).toEqual(handBefore);
    expect(s.room.rules!.pools.p1).toEqual({ energy: 2, power: {} });
    expect(s.findBoardCardAnywhere("Treasure Hunter")?.id).toBe(target.id);
    s.expectEvents("play_cancelled");
  });

  it("rejects cancelling the same prompt twice and another seat's prompt", () => {
    const s = scenario({ p1: { hand: ["Gust"], energy: 2 } });
    placeUnit(s, "p2", "Treasure Hunter", "battlefieldA", "stale-target-a");
    placeUnit(s, "p2", "Treasure Hunter", "battlefieldA", "stale-target-b");
    s.as("p1").play("Gust").expectOk();
    const prompt = promptOf(s);

    s.as("p2").apply({ type: "rules_cancel", promptId: prompt.id }).expectError("illegal_action");
    expect(s.room.rules?.prompt?.id).toBe(prompt.id);

    s.as("p1").apply({ type: "rules_cancel", promptId: prompt.id }).expectOk();
    s.as("p1").apply({ type: "rules_cancel", promptId: prompt.id }).expectError("no_pending_prompt");
  });

  it("multi-target spells keep the prompt open for every target, then bind them together", () => {
    const s = scenario({
      p1: { hand: ["Back to Back"], energy: 5 },
      extraCards: { p1: ["Back to Back"] },
    });
    const first = placeUnit(s, "p1", "Treasure Hunter", "base", "back-a");
    const second = placeUnit(s, "p1", "Caitlyn, Patrolling", "base", "back-b");
    placeUnit(s, "p1", "Treasure Hunter", "base", "back-c");

    s.as("p1").play("Back to Back").expectOk();
    const prompt = promptOf(s);
    expect(prompt.kind).toBe("choose-target");
    expect(prompt.min).toBe(2);
    expect(prompt.max).toBe(2);
    expect(prompt.cancellable).toBe(true);
    expect(prompt.options?.map((option) => option.id)).toEqual(
      expect.arrayContaining([first.id, second.id]),
    );

    s.as("p1").choose({ optionIds: [first.id, second.id] }).expectOk();

    expect(s.room.rules?.prompt).toBe(null);
    const item = s.room.rules!.chain.at(-1)!;
    expect(item.status).toBe("finalized");
    expect(item.choices["target:0"]).toEqual([first.id, second.id]);
  });
});
