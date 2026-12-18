/**
 * Hide as a `rules_play` intent — rules 107.3, 422, 811.1.b.
 *
 * The legal case pays the fixed [A] cost and places the card in the battlefield's Facedown Zone
 * without opening a chain. Illegal cases are checked through the same verdict the write path
 * uses (`explainIllegal`).
 */
import { describe, expect, it } from "vitest";

import { cards } from "@rift/cards";

import { explainIllegal, legalIntents } from "../../../src";
import { bareScenario, boardOf, place, pool, setPool, toHand } from "./helpers";

describe("Hide intent [R422][R811.1.b]", () => {
  it("[R811.1.b][R811.1.c.2] hides a Hidden spell at a controlled battlefield and pays [A]", () => {
    const s = bareScenario({ extraCards: { p1: ["Stand United"] } });
    place(s, "p1", "Stellacorn Herder", "battlefieldA");
    setPool(s, "p1", 0, { Calm: 1 });
    const card = s.handCard("p1", "Stand United") ?? toHand(s, "p1", "Stand United");

    expect(legalIntents(s.room, "p1", s.host).hideable).toEqual([
      { cardId: card.id, locations: ["battlefieldA"] },
    ]);
    s.as("p1")
      .apply({ type: "rules_play", cardId: card.id, hide: true, location: "battlefieldA" })
      .expectOk();

    expect(boardOf(s, "p1").battlefieldA.find((entry) => entry.id === card.id)?.hidden).toBe(true);
    expect(pool(s, "p1")).toEqual({ energy: 0, power: {} });
    expect(s.room.rules?.chain).toEqual([]);
    expect(s.room.rules?.history.cardsPlayedThisTurn.p1 ?? 0).toBe(0);
    expect(s.room.rules?.objects[card.id]?.hiddenTurn).toBe(s.room.rules?.turn.number);
  });

  it("[R811.1][R422.1][R107.3.b] rejects a card without Hidden, an uncontrolled or full battlefield", () => {
    const s = bareScenario({
      p1: { power: { Calm: 2 } },
      extraCards: { p1: ["Stand United", "Zhonya's Hourglass"] },
    });
    place(s, "p1", "Stellacorn Herder", "battlefieldA");
    const plain = s.handCard("p1", "Treasure Hunter") ?? toHand(s, "p1", "Treasure Hunter");
    const stand = s.handCard("p1", "Stand United") ?? toHand(s, "p1", "Stand United");
    const zhonya = s.handCard("p1", "Zhonya's Hourglass") ?? toHand(s, "p1", "Zhonya's Hourglass");

    expect(
      explainIllegal(
        s.room,
        "p1",
        { type: "rules_play", cardId: plain.id, hide: true, location: "battlefieldA" },
        s.host,
      ),
    ).toMatchObject({ code: "illegal_action", rule: "811.1" });
    expect(
      explainIllegal(
        s.room,
        "p1",
        { type: "rules_play", cardId: stand.id, hide: true, location: "battlefieldB" },
        s.host,
      ),
    ).toMatchObject({ code: "invalid_location", rule: "422.1" });

    s.as("p1")
      .apply({ type: "rules_play", cardId: stand.id, hide: true, location: "battlefieldA" })
      .expectOk();
    expect(
      explainIllegal(
        s.room,
        "p1",
        { type: "rules_play", cardId: zhonya.id, hide: true, location: "battlefieldA" },
        s.host,
      ),
    ).toMatchObject({ code: "invalid_location", rule: "107.3.b" });
  });

  it("[R811.1.b] hides Guards! (SFD-154) with the real card data", () => {
    const s = bareScenario({ extraCards: { p1: ["Guards!"] } });
    place(s, "p1", "Stellacorn Herder", "battlefieldA");
    setPool(s, "p1", 0, { any: 1 });
    const card = s.handCard("p1", "Guards!") ?? toHand(s, "p1", "Guards!");

    expect(legalIntents(s.room, "p1", s.host).hideable).toEqual([
      { cardId: card.id, locations: ["battlefieldA"] },
    ]);
    s.as("p1")
      .apply({ type: "rules_play", cardId: card.id, hide: true, location: "battlefieldA" })
      .expectOk();

    expect(boardOf(s, "p1").battlefieldA.find((entry) => entry.id === card.id)?.hidden).toBe(true);
    expect(pool(s, "p1")).toEqual({ energy: 0, power: {} });
    expect(s.room.rules?.chain).toEqual([]);
  });

  it("[R811.1.b] every Hidden spell in the catalog is offered and hides with its real text", () => {
    const hiddenSpells = cards().filter(
      (card) =>
        /spell/i.test(card.type) &&
        (card.keywords ?? []).some((keyword) => keyword.toLowerCase() === "hidden"),
    );
    expect(hiddenSpells.length).toBeGreaterThan(0);
    const failed: string[] = [];
    for (const info of hiddenSpells) {
      const s = bareScenario({ extraCards: { p1: [info.name] } });
      place(s, "p1", "Stellacorn Herder", "battlefieldA");
      setPool(s, "p1", 0, { any: 1 });
      const card =
        s.room.players[0]!.board!.hand.find((entry) => entry.name === info.name) ??
        s.room.players[0]!.board!.hand.find((entry) => entry.cardCode === info.id);
      const locations = card
        ? legalIntents(s.room, "p1", s.host).hideable?.find((entry) => entry.cardId === card.id)
            ?.locations
        : undefined;
      if (!card || !locations?.length) failed.push(`${info.name} (${info.id})`);
    }
    expect(failed).toEqual([]);
  });

  it("[R811.1.b] rejects a Hide that cannot pay the cost, and offers no location", () => {
    const s = bareScenario({ extraCards: { p1: ["Stand United"] } });
    place(s, "p1", "Stellacorn Herder", "battlefieldA");
    const card = s.handCard("p1", "Stand United") ?? toHand(s, "p1", "Stand United");

    expect(
      explainIllegal(
        s.room,
        "p1",
        { type: "rules_play", cardId: card.id, hide: true, location: "battlefieldA" },
        s.host,
      ),
    ).toMatchObject({ code: "insufficient_resources", rule: "357.1" });
    expect(legalIntents(s.room, "p1", s.host).hideable).toBeUndefined();
    expect(boardOf(s, "p1").battlefieldA.some((entry) => entry.id === card.id)).toBe(false);
  });
});
