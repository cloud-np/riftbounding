import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { CardInstance, RoomPlayer } from "@rift/protocol";

import { UnitSelectionHint } from "../UnitSelectionHint";
import {
  groupMoveDestinations,
  groupMoveGesture,
  groupMoveIntents,
  isGroupSelectableUnit,
  selectedUnitsOnBoard,
  selectionHintText,
  toggleUnitSelection,
} from "../unit-selection";

function card(overrides: Partial<CardInstance> & Pick<CardInstance, "id">): CardInstance {
  return {
    name: overrides.id,
    source: "mainDeck",
    exhausted: false,
    createdAt: 0,
    type: "Unit",
    ...overrides,
  } as CardInstance;
}

function player(board: Record<string, CardInstance[]>): RoomPlayer {
  return { id: "p1", name: "Alice", board } as unknown as RoomPlayer;
}

describe("unit group selection state", () => {
  it("selects ready friendly Units on base/battlefields and ignores everything else", () => {
    expect(isGroupSelectableUnit(card({ id: "ready" }), "base", "self")).toBe(true);
    expect(isGroupSelectableUnit(card({ id: "ready" }), "battlefieldA", "self")).toBe(true);
    expect(isGroupSelectableUnit(card({ id: "hidden", hidden: true }), "base", "self")).toBe(false);
    expect(isGroupSelectableUnit(card({ id: "tired", exhausted: true }), "base", "self")).toBe(
      false,
    );
    expect(isGroupSelectableUnit(card({ id: "spell", type: "Spell" }), "base", "self")).toBe(false);
    expect(isGroupSelectableUnit(card({ id: "hand" }), "hand", "self")).toBe(false);
    expect(isGroupSelectableUnit(card({ id: "enemy" }), "base", "opponent")).toBe(false);
  });

  it("toggles in selection order and re-adds at the end", () => {
    let selected = toggleUnitSelection(new Set(), "a");
    selected = toggleUnitSelection(selected, "b");
    selected = toggleUnitSelection(selected, "c");
    expect([...selected]).toEqual(["a", "b", "c"]);
    selected = toggleUnitSelection(selected, "b");
    expect([...selected]).toEqual(["a", "c"]);
    selected = toggleUnitSelection(selected, "b");
    expect([...selected]).toEqual(["a", "c", "b"]);
  });

  it("collects only the selected board Units in selection order", () => {
    const a = card({ id: "a" });
    const b = card({ id: "b" });
    const hidden = card({ id: "hidden", hidden: true });
    const entries = selectedUnitsOnBoard(
      player({
        base: [a, hidden],
        battlefieldA: [b],
        hand: [card({ id: "hand" })],
      }),
      new Set(["hand", "hidden", "b", "a", "missing"]),
    );
    expect(entries.map((entry) => [entry.card.id, entry.zone])).toEqual([
      ["b", "battlefieldA"],
      ["a", "base"],
    ]);
  });
});

describe("group Standard Move destinations and intents", () => {
  it("keeps only battlefields where the whole selected group may move", () => {
    const moves = [
      { unitIds: ["a", "b", "c"], to: "battlefieldA" as const },
      { unitIds: ["a"], to: "battlefieldB" as const },
      { unitIds: ["a"], to: "base" as const },
      { unitIds: ["b", "c"], to: "battlefieldC" as const },
    ];
    expect([...groupMoveDestinations(moves, ["a", "b"]).values()]).toEqual(["battlefieldA"]);
    expect([...groupMoveDestinations(moves, ["b", "c"]).values()]).toEqual([
      "battlefieldA",
      "battlefieldC",
    ]);
    expect([...groupMoveDestinations(moves, ["a"]).values()]).toEqual([
      "battlefieldA",
      "battlefieldB",
    ]);
    expect(groupMoveDestinations(moves, []).size).toBe(0);
    expect(groupMoveDestinations(null, ["a"]).size).toBe(0);
  });

  it("sandbox gets one move_card per unit, strict gets one gesture with cardIds", () => {
    const entries = [
      { card: card({ id: "a" }), zone: "base" as const },
      { card: card({ id: "b" }), zone: "battlefieldA" as const },
    ];
    expect(groupMoveIntents(entries, "battlefieldB")).toEqual([
      { type: "move_card", from: "base", to: "battlefieldB", cardId: "a" },
      { type: "move_card", from: "battlefieldA", to: "battlefieldB", cardId: "b" },
    ]);
    expect(groupMoveGesture(entries, "battlefieldB")).toEqual({
      type: "move_card",
      from: "base",
      to: "battlefieldB",
      cardId: "a",
      cardIds: ["a", "b"],
    });
    expect(groupMoveGesture([], "battlefieldB")).toBeNull();
  });
});

describe("unit selection hint", () => {
  it("names the count and the Esc affordance", () => {
    const html = renderToStaticMarkup(createElement(UnitSelectionHint, { count: 3 }));
    expect(html).toContain('data-testid="unit-selection-hint"');
    expect(html).toContain('data-selected-count="3"');
    expect(html).toContain("3 units selected");
    expect(html).toContain("drag or click a battlefield to move");
    expect(html).toContain("Esc");
    expect(html).toContain("to clear");
  });

  it("pluralizes one unit and renders nothing with no selection", () => {
    expect(selectionHintText(1)).toBe("1 unit selected — drag or click a battlefield to move");
    expect(selectionHintText(2)).toBe("2 units selected — drag or click a battlefield to move");
    expect(renderToStaticMarkup(createElement(UnitSelectionHint, { count: 0 }))).toBe("");
  });
});
