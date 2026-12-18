import { describe, expect, it } from "vitest";

import { getCardByName } from "@rift/cards";
import type { CardInstance } from "@rift/protocol";

import { buildCardMenu, buildHandMenu, buildPileMenu, buildZoneMenu } from "../menu-builders";

function card(overrides: Partial<CardInstance> = {}): CardInstance {
  return {
    id: "card_1",
    name: "Rebuke",
    source: "mainDeck",
    exhausted: false,
    createdAt: 0,
    type: "Spell",
    ...overrides,
  };
}

const base = {
  isSelf: true,
  canAct: true,
  targetingAvailable: false,
  hasTargetArrows: false,
  equipTargetAvailable: false,
  empowerable: false,
  revealAllowed: true,
  isNeeko: false,
  isOrianna: false,
};

describe("card context menu", () => {
  it("keeps the original board-card order and groups", () => {
    const entries = buildCardMenu({ ...base, zone: "base", card: card({ type: "Unit" }) });
    expect(entries.map((entry) => entry.id)).toEqual(["ping", "reveal"]);
    expect(entries.map((entry) => entry.group)).toEqual([0, 3]);
  });

  it("omits banish for champion and adds play-hidden only for hidden champions", () => {
    const plain = buildCardMenu({ ...base, zone: "champion", card: card() });
    expect(plain.map((entry) => entry.id)).not.toContain("banish");
    expect(plain.map((entry) => entry.id)).not.toContain("play-hidden");
    const hidden = buildCardMenu({
      ...base,
      zone: "champion",
      card: card({ keywords: ["Hidden"] }),
    });
    expect(hidden.map((entry) => entry.id)).toContain("play-hidden");
  });

  it("rune cards only keep the non-manual ping entry", () => {
    const entries = buildCardMenu({ ...base, zone: "runeArea", card: card({ type: "Rune" }) });
    expect(entries.map((entry) => entry.id)).toEqual(["ping"]);
  });

  it("adds target/clear/equip/reveal rows but never manual actions", () => {
    const entries = buildCardMenu({
      ...base,
      zone: "battlefieldA",
      card: card({ type: "Unit", temporaryMightBuff: 2 }),
      targetingAvailable: true,
      hasTargetArrows: true,
      equipTargetAvailable: true,
      empowerable: true,
    });
    expect(entries.map((entry) => entry.id)).toEqual([
      "ping",
      "target",
      "clear-targets",
      "equip",
      "reveal",
    ]);
  });

  it("hand menu order is play → reveal → auto-pay without manual moves", () => {
    const entries = buildHandMenu({
      card: card({ revealedToOpponent: true }),
      canAct: true,
      autoPayAvailable: true,
      revealAllowed: true,
    });
    expect(entries.map((entry) => entry.id)).toEqual(["play", "reveal", "auto-pay"]);
    expect(entries.find((entry) => entry.id === "reveal")?.labelKey).toBe("sim.hideFromOpponent");
  });

  it("hand menu offers the Hide action for Hidden cards", () => {
    const entries = buildHandMenu({
      card: card({ keywords: ["Hidden"] }),
      canAct: true,
      autoPayAvailable: false,
      revealAllowed: true,
    });
    expect(entries.map((entry) => entry.id)).toContain("play-hidden");
  });

  it("recognizes the real Guards! from the catalog even when the instance has no keyword array", () => {
    const guards = getCardByName("Guards!")!;
    const entries = buildHandMenu({
      card: card({
        name: guards.name,
        cardCode: guards.id,
        type: guards.type,
        text: guards.text,
      }),
      canAct: true,
      autoPayAvailable: false,
      revealAllowed: true,
    });
    expect(entries.map((entry) => entry.id)).toContain("play-hidden");
  });

  it("pile menu keeps inspection entries but hides manual draw / burn / shuffle", () => {
    const entries = buildPileMenu({ slot: "mainDeck", owner: "self", count: 20, canAct: true });
    expect(entries.map((entry) => entry.id)).toEqual([
      "look",
      "look_main_deck",
      "look_bottom",
      "search_deck",
    ]);
    expect(entries.map((entry) => entry.id)).not.toContain("press");
  });

  it("runes and hand zone menus only keep non-manual entries", () => {
    const runes = buildZoneMenu("runeArea", { owner: "self", canAct: true, hasRune: true });
    expect(runes.map((entry) => entry.id)).toEqual([]);
    const hand = buildZoneMenu("hand", { owner: "self", canAct: true, handRevealed: false });
    expect(hand.map((entry) => entry.id)).toEqual(["hand_reveal"]);
  });
});
