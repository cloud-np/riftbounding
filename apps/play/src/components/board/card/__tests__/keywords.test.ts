import { describe, expect, it } from "vitest";

import { getCardByName } from "@rift/cards";
import type { CardInstance } from "@rift/protocol";

import { cardHasKeyword, hasHiddenKeyword } from "../keywords";

function card(overrides: Partial<CardInstance>): CardInstance {
  return {
    id: "card_1",
    name: "Rebuke",
    source: "mainDeck",
    exhausted: false,
    createdAt: 0,
    ...overrides,
  };
}

const guards = getCardByName("Guards!")!;

describe("client card keywords", () => {
  it("recognizes the real Guards! Hidden keyword when the instance carries no keyword array", () => {
    const instance = card({
      name: guards.name,
      cardCode: guards.id,
      type: guards.type,
      text: guards.text,
    });
    expect(instance.keywords).toBeUndefined();
    expect(hasHiddenKeyword(instance)).toBe(true);
  });

  it("parses Hidden from the real errata text when no catalog code is present", () => {
    const instance = card({ name: guards.name, type: guards.type, text: guards.text });
    expect(hasHiddenKeyword(instance)).toBe(true);
  });

  it("does not invent keywords on ordinary cards", () => {
    const rebuke = getCardByName("Rebuke")!;
    const instance = card({
      name: rebuke.name,
      cardCode: rebuke.id,
      type: rebuke.type,
      text: rebuke.text,
      keywords: [],
    });
    expect(hasHiddenKeyword(instance)).toBe(false);
    expect(cardHasKeyword(instance, "Hidden")).toBe(false);
  });
});
