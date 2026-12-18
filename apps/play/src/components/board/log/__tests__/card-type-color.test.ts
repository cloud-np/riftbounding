import { describe, expect, it } from "vitest";

import { getCardByName } from "@rift/cards";

import { CARD_TYPE_COLORS, cardTypeColor, cardTypeTone } from "../card-type-color";

describe("cardTypeTone", () => {
  it("maps catalog types to distinct tones", () => {
    expect(cardTypeTone({ type: "Spell" })).toBe("spell");
    expect(cardTypeTone({ type: "Gear" })).toBe("gear");
    expect(cardTypeTone({ type: "Legend" })).toBe("legend");
    expect(cardTypeTone({ type: "Battlefield" })).toBe("battlefield");
    expect(cardTypeTone({ type: "Rune" })).toBe("rune");
    expect(cardTypeTone(null)).toBe("other");
  });
  it("tells champion units from ordinary units using the real catalog", () => {
    expect(cardTypeTone(getCardByName("Blazing Scorcher"))).toBe("unit");
    const champion = getCardByName("Ahri, Inquisitive");
    expect(champion && cardTypeTone(champion)).toBe("champion");
  });
  it("gives every tone its own colour", () => {
    const colors = Object.values(CARD_TYPE_COLORS);
    expect(new Set(colors).size).toBe(colors.length);
    expect(cardTypeColor({ type: "Spell" })).toBe(CARD_TYPE_COLORS.spell);
  });
});
