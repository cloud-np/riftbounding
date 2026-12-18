/**
 * "Recycle one of your runes" is a resolution-time pick (355.18 / 355.10.f), not a target:
 * the effect offers the eligible Rune Area runes, the owner answers one, and 417.1.b puts it on
 * the bottom of the Rune Deck. Domain-restricted text only offers that Domain's runes; when at
 * most one rune is legal the existing single-choice convention picks it without a prompt.
 */
import { describe, expect, it } from "vitest";

import type { Effect, RulesDomain } from "@rift/protocol";

import { scenario } from "../../scenarios/dsl";
import { boardOf, run } from "./helpers";

function recycleChosenRune(domain?: RulesDomain | RulesDomain[]): Effect {
  return {
    op: "seq",
    effects: [
      {
        op: "choose",
        key: "rune",
        selector: {
          cardType: "rune",
          zone: "runeArea",
          controller: "self",
          ...(domain ? { domain } : {}),
        },
        min: 1,
        max: 1,
      },
      { op: "recycle", target: { targetRef: "rune" } },
    ],
  };
}

function withRunes(runes: string[] = ["Calm Rune", "Chaos Rune"]) {
  return scenario({ p1: { runes } });
}

const runeIds = (s: ReturnType<typeof withRunes>) =>
  boardOf(s, "p1").runeArea.map((rune) => rune.id);

const runeDeckHas = (s: ReturnType<typeof withRunes>, id: string) =>
  boardOf(s, "p1").runeDeck.some((rune) => rune.id === id);

describe("recycle a chosen rune [R355.18][R355.10.f][R417.1.b]", () => {
  it("asks for one of the owner's runes and recycles the chosen rune", () => {
    const s = withRunes();
    const runes = runeIds(s);

    run(s, recycleChosenRune());
    const prompt = s.expectPrompt("choose-card", "p1").room.rules!.prompt!;
    expect(prompt.options!.map((option) => option.id).sort()).toEqual([...runes].sort());

    const chosen = runes[0]!;
    s.as("p1")
      .choose({ optionIds: [chosen] })
      .expectOk();
    expect(s.room.rules?.prompt).toBeNull();
    expect(runeIds(s)).not.toContain(chosen);
    expect(runeDeckHas(s, chosen)).toBe(true);
  });

  it("offers only runes of the restricted Domain", () => {
    const s = withRunes();
    const calmId = boardOf(s, "p1").runeArea.find((rune) => rune.name === "Calm Rune")!.id;

    run(s, recycleChosenRune("Calm"));
    // Exactly one Calm rune is legal: no prompt, the existing single-choice path recycles it.
    expect(s.room.rules?.prompt).toBeNull();
    expect(runeIds(s)).not.toContain(calmId);
    expect(runeDeckHas(s, calmId)).toBe(true);
  });

  it("still asks when a Domain restriction leaves several runes", () => {
    const s = withRunes(["Calm Rune", "Calm Rune", "Calm Rune"]);
    const calm = boardOf(s, "p1")
      .runeArea.filter((rune) => rune.name === "Calm Rune")
      .map((rune) => rune.id);
    expect(calm.length).toBeGreaterThan(1);

    run(s, recycleChosenRune("Calm"));
    const prompt = s.expectPrompt("choose-card", "p1").room.rules!.prompt!;
    expect(prompt.options!.map((option) => option.id).sort()).toEqual([...calm].sort());
  });

  it("auto-picks when the Rune Area has a single rune", () => {
    const s = withRunes();
    const board = boardOf(s, "p1");
    const only = board.runeArea[0]!;
    board.runeArea.splice(0, board.runeArea.length, only);

    run(s, recycleChosenRune());
    expect(s.room.rules?.prompt).toBeNull();
    expect(boardOf(s, "p1").runeArea).toHaveLength(0);
    expect(runeDeckHas(s, only.id)).toBe(true);
  });

  it("rejects an id that is not one of the offered runes", () => {
    const s = withRunes();
    run(s, recycleChosenRune());
    const prompt = s.expectPrompt("choose-card", "p1").room.rules!.prompt!;
    const before = runeIds(s);

    s.as("p1")
      .choose({ optionIds: ["not-a-rune"] })
      .expectError("invalid_choice");
    expect(s.room.rules?.prompt?.id).toBe(prompt.id);
    expect(runeIds(s)).toEqual(before);
  });
});
