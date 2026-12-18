/**
 * Board flow for spells: play first (drop anywhere / Play action / double-click), then choose
 * the target from the highlighted prompt. A direct drop on a legal target stays a shortcut.
 *
 * These tests use the real strict engine behind the same pure helpers the board calls, so the
 * wire gesture (`chain_add` / `toggle_exhausted`) is translated exactly as in a live room.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { applyGameAction } from "@rift/engine";
import type { RulesIntent } from "@rift/protocol";

import { createTranslator } from "@rift/i18n";

import { buildDropIntent } from "../../drag/drop-intents";
import {
  computeStrictDragLegality,
  strictDropAllowed,
  strictDropTargetCard,
} from "../strict-drop-legality";
import { promptCancelIntent, promptIsCancellable } from "../../interaction/cancel";
import { promptHasBoardTargets, strictPromptClick } from "../strict-interaction";
import { StrictPromptDialog } from "../StrictPromptDialog";

import { placeUnit } from "../../../../../../../packages/rules/test/rules/combat/helpers";
import { scenario, type RulesScenario } from "../../../../../../../packages/rules/test/scenarios/dsl";

const noop = () => undefined;
const t = createTranslator("en");

function handSpellDrop(
  s: RulesScenario,
  cardId: string,
  targetZone: "base" | "battlefieldA" | "battlefieldB",
  targetCard: { id: string } | null = null,
) {
  return buildDropIntent({
    source: {
      kind: "boardCard",
      payload: { zone: "hand", cardId, exhausted: false, hidden: false },
      card: s.handCard("p1", "Gust")!,
    },
    targetZone,
    targetOwner: "self",
    viewerId: "p1",
    actorPlayerId: "p1",
    targetCard: targetCard as never,
    includeTarget: true,
  });
}

describe("spell play-first targeting [R355.7][R411.2]", () => {
  it("lets a targeted spell drop on any board zone and opens the target prompt", () => {
    const s = scenario({ p1: { hand: ["Gust"], energy: 2 } });
    const target = placeUnit(s, "p2", "Treasure Hunter", "battlefieldA", "drop-target-a");
    placeUnit(s, "p2", "Treasure Hunter", "battlefieldA", "drop-target-b");
    const spell = s.handCard("p1", "Gust")!;

    const legality = computeStrictDragLegality(s.room, "p1", { cardId: spell.id, zone: "hand" });
    // The legal enemy target is still offered (direct-drop shortcut) …
    expect(legality.targetIds.has(target.id)).toBe(true);
    // … but every play area accepts the bare play gesture, even though the spell has a target.
    for (const zone of ["base", "battlefieldA", "battlefieldB", "battlefieldC", "battlefieldToken"]) {
      expect(strictDropAllowed(legality, { zone }), zone).toBe(true);
    }
    // A non-target card under the pointer must not be smuggled into the gesture.
    expect(strictDropTargetCard({ id: "not-a-target" }, legality, { strict: true })).toBeNull();

    const drop = handSpellDrop(s, spell.id, "base");
    expect(drop).toMatchObject({ type: "chain_add", from: "hand", cardId: spell.id });
    expect(drop).not.toHaveProperty("targetCardId");

    const played = applyGameAction(s.room, "p1", drop as never, s.ctx);
    expect(played.ok).toBe(true);
    if (!played.ok) return;
    const prompt = played.state.rules?.prompt;
    expect(prompt?.kind).toBe("choose-target");
    expect(prompt?.cancellable).toBe(true);
    expect(prompt && promptHasBoardTargets(played.state, prompt)).toBe(true);
    expect(played.state.rules?.chain[0]?.status).toBe("pending");
    expect(played.state.rules?.chain[0]?.paid).toBeUndefined();

    // Clicking the highlighted unit answers the prompt (the board sends its use gesture).
    const click = strictPromptClick(prompt!, true, "battlefieldA", target.id);
    expect(click).toMatchObject({
      type: "toggle_exhausted",
      zone: "battlefieldA",
      cardId: target.id,
    });
    const answered = applyGameAction(played.state, "p1", click as never, s.ctx);
    expect(answered.ok).toBe(true);
    if (!answered.ok) return;
    expect(answered.state.rules?.prompt).toBeNull();
    expect(answered.state.rules?.chain.at(-1)?.status).toBe("finalized");
    expect(answered.state.rules?.pools.p1).toEqual({ energy: 1, power: {} });
  });

  it("keeps the direct drop-on-target shortcut", () => {
    const s = scenario({ p1: { hand: ["Gust"], energy: 2 } });
    const target = placeUnit(s, "p2", "Treasure Hunter", "battlefieldA", "drop-target-a");
    placeUnit(s, "p2", "Treasure Hunter", "battlefieldA", "drop-target-b");
    const spell = s.handCard("p1", "Gust")!;
    const legality = computeStrictDragLegality(s.room, "p1", { cardId: spell.id, zone: "hand" });
    expect(strictDropTargetCard(target, legality, { strict: true })).toBe(target);

    const drop = handSpellDrop(s, spell.id, "battlefieldA", target);
    expect(drop).toMatchObject({
      type: "chain_add",
      cardId: spell.id,
      targetCardId: target.id,
    });
    const played = applyGameAction(s.room, "p1", drop as never, s.ctx);
    expect(played.ok).toBe(true);
    if (!played.ok) return;
    // The target was bound up front: no prompt, the play is finalized immediately.
    expect(played.state.rules?.prompt).toBeNull();
    expect(played.state.rules?.chain.at(-1)?.status).toBe("finalized");
    expect(played.state.rules?.chain.at(-1)?.choices["target:0"]).toEqual([target.id]);
  });

  it("cancels the target prompt from the board: card returns to hand, nothing paid", () => {
    const s = scenario({ p1: { hand: ["Gust"], energy: 2 } });
    placeUnit(s, "p2", "Treasure Hunter", "battlefieldA", "cancel-drop-a");
    placeUnit(s, "p2", "Treasure Hunter", "battlefieldA", "cancel-drop-b");
    const spell = s.handCard("p1", "Gust")!;
    const handBefore = s.room.players[0]!.board!.hand.map((card) => card.id);

    const played = applyGameAction(s.room, "p1", handSpellDrop(s, spell.id, "base") as never, s.ctx);
    expect(played.ok).toBe(true);
    if (!played.ok) return;
    const prompt = played.state.rules?.prompt;
    expect(prompt).toBeTruthy();
    expect(promptIsCancellable(prompt)).toBe(true);

    const cancel = promptCancelIntent(prompt!) as unknown as RulesIntent;
    const result = applyGameAction(played.state, "p1", cancel, s.ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.rules?.prompt).toBeNull();
    expect(result.state.rules?.chain).toEqual([]);
    expect(result.state.players[0]!.board!.hand.map((card) => card.id)).toEqual(handBefore);
    expect(result.state.rules?.pools.p1).toEqual({ energy: 2, power: {} });
  });

  it("offers Cancel play for a cancellable dialog prompt (multi-target) and not for a forced one", () => {
    const s = scenario({
      p1: { hand: ["Back to Back"], energy: 5 },
      extraCards: { p1: ["Back to Back"] },
    });
    placeUnit(s, "p1", "Treasure Hunter", "base", "dialog-a");
    placeUnit(s, "p1", "Caitlyn, Patrolling", "base", "dialog-b");
    placeUnit(s, "p1", "Treasure Hunter", "base", "dialog-c");
    s.as("p1").play("Back to Back").expectOk();
    const prompt = s.room.rules!.prompt!;
    expect(prompt.min).toBe(2);
    expect(prompt.max).toBe(2);

    const cancellable = renderToStaticMarkup(
      createElement(StrictPromptDialog, {
        room: s.room,
        prompt,
        t,
        onAnswer: noop,
        onCancel: noop,
      }),
    );
    expect(cancellable).toContain('data-prompt-cancellable="true"');
    expect(cancellable).toContain('data-testid="strict-prompt-cancel-play"');

    const forcedRules = structuredClone(s.room.rules!);
    forcedRules.prompt = { ...prompt, cancellable: undefined };
    const forcedHtml = renderToStaticMarkup(
      createElement(StrictPromptDialog, {
        room: { ...s.room, rules: forcedRules },
        prompt: forcedRules.prompt,
        t,
        onAnswer: noop,
        onCancel: noop,
      }),
    );
    expect(forcedHtml).not.toContain('data-testid="strict-prompt-cancel-play"');
  });
});
