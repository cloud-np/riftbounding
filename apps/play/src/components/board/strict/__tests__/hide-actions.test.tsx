/**
 * 811.1.b Hide affordances: legal single/multi-battlefield resolution, disabled reasons and
 * the two visible surfaces (hovered hand-card strip, battlefield targeting highlight).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { getCardByName } from "@rift/cards";
import { strictLegalIntents } from "@rift/engine";
import { createTranslator } from "@rift/i18n";
import type { CardInstance, Room } from "@rift/protocol";

import { BattlefieldLayer } from "@/components/board/layout/BattlefieldLayer";
import { BoardInteractionContext } from "@/components/board/interaction/context";
import type { BoardInteractionValue, DropZoneHandlers } from "@/components/board/interaction/types";
import { HandCardActions } from "@/components/board/interaction/HandSlot";
import { computeStrictDragLegality, strictDropAllowed } from "../strict-drop-legality";
import { hideAvailability, hideIntent, hideReasonText, resolveHideAction } from "../hide-actions";
import {
  addSyntheticCard,
  apply,
  EVELYNN_ENTRANCING,
  strictGestureRoom,
} from "../../../../../../../packages/engine/test/strict-gestures-fixture";

const t = createTranslator("en");
const noop = () => undefined;

function guardsSpec(id: string) {
  const catalog = getCardByName("Guards!")!;
  return {
    id,
    name: catalog.name,
    cardCode: catalog.id,
    type: catalog.type,
    text: catalog.text ?? "",
    // Real rooms may have no keyword array; the rules text/catalog must still say Hidden.
    keywords: undefined,
    domains: [...catalog.domains],
    energyCost: catalog.energyCost,
    might: catalog.might,
  };
}

function addGuards(room: Room, id = "synthetic-guards") {
  return addSyntheticCard(room, "p1", guardsSpec(id), "hand");
}

function legalFor(room: Room) {
  return strictLegalIntents(room, "p1")!;
}

const EMPTY_DROP_HANDLERS: DropZoneHandlers = {
  onDragEnter: noop,
  onDragOver: noop,
  onDragLeave: noop,
  onDrop: noop,
  onContextMenu: noop,
};

function renderBattlefields(room: Room, hideTargetZones: ReadonlySet<string>): string {
  const value = {
    slotProps: {
      state: room,
      viewerId: "p1",
      controlledPlayerIds: ["p1"],
      dispatch: noop,
      mode: "multiplayer",
    },
    strictView: null,
    drag: {
      active: false,
      kind: null,
      sourceZone: null,
      sourceOwner: null,
      sourceCardId: null,
      overZone: null,
      overOwner: null,
      toIndex: null,
    },
    armedAction: { kind: "hide", cardId: "guards", from: "hand", cardName: "Guards!" },
    canAct: true,
    strictPromptOptionIds: new Set<string>(),
    strictPromptHoverId: null,
    hideTargetZones,
    hideCardAt: noop,
    getDropZoneHandlers: () => EMPTY_DROP_HANDLERS,
    getHideDropZoneHandlers: () => EMPTY_DROP_HANDLERS,
  } as unknown as BoardInteractionValue;
  const viewer = room.players[0]!;
  return renderToStaticMarkup(
    createElement(
      BoardInteractionContext.Provider,
      { value },
      createElement(BattlefieldLayer, {
        room,
        viewer,
        opponents: [room.players[1]!],
        battlefields: {
          own: { zone: "battlefieldA", name: "Altar to Unity" },
          opponent: { zone: "battlefieldB", name: "Bandle Tree" },
        },
      }),
    ),
  );
}

describe("strict Hide action [R811.1.b]", () => {
  it("offers the real Guards! a legal Hide and auto-hides when one battlefield is available", () => {
    const fixture = strictGestureRoom();
    const card = addGuards(fixture.room);
    const legal = legalFor(fixture.room);
    const availability = hideAvailability(fixture.room, "p1", card.id, legal);

    expect(availability.canHide).toBe(true);
    expect(availability.locations).toEqual(["battlefieldA"]);
    expect(resolveHideAction(legal, card.id)).toEqual({
      kind: "hide",
      location: "battlefieldA",
    });

    const legality = computeStrictDragLegality(fixture.room, "p1", {
      cardId: card.id,
      zone: "hand",
    });
    expect(legality.hideZones.has("battlefieldA")).toBe(true);
    expect(strictDropAllowed(legality, { zone: "battlefieldA", hide: true })).toBe(true);
    expect(strictDropAllowed(legality, { zone: "battlefieldB", hide: true })).toBe(false);

    const room = apply(
      fixture.room,
      "p1",
      hideIntent(card.id, "hand", "battlefieldA") as Record<string, unknown> & { type: string },
      fixture.ctx,
    );
    expect(room.players[0]?.board?.battlefieldA.find((entry) => entry.id === card.id)?.hidden).toBe(
      true,
    );
    expect(room.rules?.chain).toEqual([]);
  });

  it("starts battlefield targeting when several battlefields are legal", () => {
    const fixture = strictGestureRoom();
    const card = addGuards(fixture.room);
    fixture.room.rules!.objects.battlefieldB = {
      ...(fixture.room.rules!.objects.battlefieldB ?? {}),
      controller: "p1",
    };

    const legal = legalFor(fixture.room);
    expect(resolveHideAction(legal, card.id)).toEqual({
      kind: "target",
      locations: ["battlefieldA", "battlefieldB"],
    });

    const html = renderBattlefields(fixture.room, new Set(["battlefieldA", "battlefieldB"]));
    expect(html.match(/data-testid="strict-hide-target-zone"/g)).toHaveLength(2);
    expect(html).toContain('data-hide-target-zone="battlefieldA"');
    expect(html).toContain('data-hide-target-zone="battlefieldB"');
    expect(html).toContain("Hide here");
    expect(html).toContain("Cost: [A]");
  });

  it("explains no controlled battlefield with the 422.1 reason", () => {
    const fixture = strictGestureRoom();
    const card = addGuards(fixture.room);
    fixture.room.rules!.objects.battlefieldA = {
      ...(fixture.room.rules!.objects.battlefieldA ?? {}),
      controller: "p2",
    };
    fixture.room.rules!.objects.battlefieldB = {
      ...(fixture.room.rules!.objects.battlefieldB ?? {}),
      controller: "p2",
    };

    const availability = hideAvailability(fixture.room, "p1", card.id, legalFor(fixture.room));
    expect(availability.canHide).toBe(false);
    expect(availability.reason).toMatchObject({ code: "invalid_location", rule: "422.1" });
    expect(hideReasonText(t, availability)).toBe(
      "You don't control a battlefield that can hold a facedown card.",
    );
  });

  it("explains a full Facedown Zone with the 107.3.b reason", () => {
    const fixture = strictGestureRoom();
    const board = fixture.room.players[0]!.board!;
    // Bandle Tree allows a second facedown card, so fill both slots before asking about a third.
    const rune = board.runeArea[0]!;
    board.runeArea.push({ ...rune, id: "extra-hide-rune", exhausted: false });
    const first = addSyntheticCard(fixture.room, "p1", EVELYNN_ENTRANCING, "hand");
    const second = addSyntheticCard(
      fixture.room,
      "p1",
      {
        id: "synthetic-hidden-spell",
        name: "Stand United",
        cardCode: "OGN-053",
        type: "Spell",
        text: "[HIDDEN] (Hide now for [Rune] to react with later for [0].)\n[ACTION] Buff a friendly unit.",
        keywords: ["Hidden"],
        domains: ["Calm"],
        energyCost: 2,
      },
      "hand",
    );
    let room = apply(
      fixture.room,
      "p1",
      { type: "move_card", from: "hand", to: "battlefieldA", cardId: first.id, asHidden: true },
      fixture.ctx,
    );
    room = apply(
      room,
      "p1",
      { type: "move_card", from: "hand", to: "battlefieldA", cardId: second.id, asHidden: true },
      fixture.ctx,
    );
    expect(
      room.players[0]?.board?.battlefieldA.filter((card) => card.hidden === true),
    ).toHaveLength(2);

    const card = addGuards(room, "synthetic-guards-third");
    const availability = hideAvailability(room, "p1", card.id, legalFor(room));

    expect(availability.canHide).toBe(false);
    expect(availability.reason).toMatchObject({ code: "invalid_location", rule: "107.3.b" });
    expect(hideReasonText(t, availability)).toBe(
      "The Facedown Zone at your battlefield is already full.",
    );
  });

  it("explains an unpayable [A] with the 357.1 reason", () => {
    const fixture = strictGestureRoom();
    const board = fixture.room.players[0]!.board!;
    board.runeArea = [];
    board.floatingEnergy = 0;
    board.floatingPower = 0;
    const card = addGuards(fixture.room);

    const availability = hideAvailability(fixture.room, "p1", card.id, legalFor(fixture.room));
    expect(availability.canHide).toBe(false);
    expect(availability.reason).toMatchObject({ code: "insufficient_resources", rule: "357.1" });
    expect(hideReasonText(t, availability)).toBe("You can't pay [A] to hide this card.");
  });

  it("explains the wrong turn with the 811.1.b timing reason", () => {
    const fixture = strictGestureRoom();
    fixture.room.rules!.turn.player = "p2";
    const card = addGuards(fixture.room);

    const availability = hideAvailability(fixture.room, "p1", card.id, legalFor(fixture.room));
    expect(availability.canHide).toBe(false);
    expect(availability.reason).toMatchObject({ code: "not_your_turn", rule: "811.1.b" });
    expect(hideReasonText(t, availability)).toContain("It isn't your turn.");
  });

  it("renders the Hide button enabled with the Hidden reminder, or disabled with its reason", () => {
    const card: CardInstance = {
      id: "guards",
      name: "Guards!",
      source: "mainDeck",
      exhausted: false,
      createdAt: 0,
      type: "Spell",
    };
    const enabled = renderToStaticMarkup(
      createElement(HandCardActions, {
        card,
        canPlay: true,
        hidden: true,
        hideEnabled: true,
        onPlay: noop,
        onHide: noop,
      }),
    );
    expect(enabled).toContain('data-testid="hand-play-action"');
    expect(enabled).toContain('data-testid="hand-hide-action"');
    expect(enabled).toContain('data-hide-enabled="true"');
    expect(enabled).toContain("pay [A]");
    expect(enabled).not.toContain('disabled=""');

    const reason = "You don't control a battlefield that can hold a facedown card.";
    const disabled = renderToStaticMarkup(
      createElement(HandCardActions, {
        card,
        canPlay: true,
        hidden: true,
        hideEnabled: false,
        hideReason: reason,
        onPlay: noop,
        onHide: noop,
      }),
    );
    expect(disabled).toContain('data-hide-enabled="false"');
    expect(disabled).toContain("data-hide-disabled-reason=");
    expect(disabled).toContain('disabled=""');
    expect(disabled).toContain("You don");
  });
});
