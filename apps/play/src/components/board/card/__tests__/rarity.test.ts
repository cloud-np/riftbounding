import { describe, expect, it } from "vitest";

import type { CardInstance } from "@rift/protocol";

import { isTokenCard, rarityTier } from "../rarity";

function card(over: Partial<CardInstance> & Pick<CardInstance, "name">): CardInstance {
  return {
    id: "test-card",
    source: "mainDeck",
    exhausted: false,
    createdAt: 0,
    type: "Unit",
    ...over,
  } as CardInstance;
}

describe("rarityTier", () => {
  it("maps printed rarities to their shine variant", () => {
    expect(rarityTier(card({ name: "Immortal Phoenix", cardCode: "OGN-037" }))).toBe("epic");
    expect(rarityTier(card({ name: "Kai'Sa, Daughter of the Void", cardCode: "OGN-247", type: "Legend" }))).toBe(
      "legendary",
    );
    expect(rarityTier(card({ name: "Darius, Trifarian", cardCode: "OGN-027A" }))).toBe("legendary");
    expect(rarityTier(card({ name: "Blazing Scorcher", cardCode: "OGN-001" }))).toBeNull();
  });

  it("keeps champion units and signature prints in the legendary tier even when the print is Epic", () => {
    expect(rarityTier(card({ name: "Kai'Sa, Survivor", cardCode: "OGN-039" }))).toBe("legendary");
    expect(rarityTier(card({ name: "Icathian Rain", cardCode: "OGN-248", type: "Spell" }))).toBe("legendary");
  });

  it("never gives tokens a shine tier, whichever token marker is present", () => {
    const tokens = [
      // The reported Recruit token: engine flag only, no card code.
      card({ id: "token-engine", name: "Recruit", source: "token", type: "Unit" }),
      // "Token" as a type word instead of the engine flag.
      card({ id: "token-type", name: "Recruit", type: "Token Unit" }),
      // "Token" as a supertype.
      card({ id: "token-subtype", name: "Mystery Unit", subtypes: ["Token"] }),
      // Token catalog card id (`_isToken` print).
      card({ id: "token-catalog-id", name: "Mech", cardCode: "SFD-T01" }),
      // Token catalog name with no instance code.
      card({ id: "token-catalog-name", name: "Brush", type: "Battlefield" }),
      // A token that otherwise looks legendary must still stay dark.
      card({ id: "token-champion", name: "Kai'Sa, Survivor", cardCode: "OGN-039", source: "token", type: "Champion Unit" }),
    ];
    for (const token of tokens) {
      expect(isTokenCard(token)).toBe(true);
      expect(rarityTier(token)).toBeNull();
    }

    expect(isTokenCard(card({ name: "Immortal Phoenix", cardCode: "OGN-037" }))).toBe(false);
  });

  it("does not let a cached token result leak onto a printed card with the same identity", () => {
    expect(
      rarityTier(card({ name: "Immortal Phoenix", cardCode: "OGN-037", source: "token", type: "Unit" })),
    ).toBeNull();
    expect(rarityTier(card({ name: "Immortal Phoenix", cardCode: "OGN-037", source: "mainDeck", type: "Unit" }))).toBe(
      "epic",
    );
  });
});
