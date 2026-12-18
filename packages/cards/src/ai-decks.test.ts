import { describe, expect, it } from "vitest";

import {
  AI_OPPONENT_DECKS,
  getAiOpponentDeck,
  getCardById,
  listAiOpponentDecks,
  parseDeckText,
  validateDeck,
} from "./index";

describe("AI opponent decks", () => {
  it("exposes 4 proving-grounds and meta decks with unique ids", () => {
    expect(listAiOpponentDecks("proving-grounds")).toHaveLength(4);
    expect(listAiOpponentDecks("meta").length).toBeGreaterThanOrEqual(8);
    expect(new Set(AI_OPPONENT_DECKS.map((d) => d.id)).size).toBe(AI_OPPONENT_DECKS.length);
    expect(getAiOpponentDeck("meta-irelia")?.group).toBe("meta");
  });

  for (const deck of AI_OPPONENT_DECKS) {
    describe(deck.id, () => {
      const parsed = parseDeckText(deck.decklist, { validateCatalog: true });

      it("resolves every card id in the catalog with a matching name", () => {
        const all = Object.values(parsed.sections).flat();
        expect(all.length).toBeGreaterThan(0);
        for (const entry of all) {
          const card = getCardById(entry.cardCode);
          expect(card, `${entry.name} [${entry.cardCode}]`).toBeDefined();
          expect(card?.name).toBe(entry.name);
        }
        expect(getCardById(parsed.sections.legend[0]?.cardCode)?.name).toBe(deck.legend);
      });

      it("is legal under standard constructed rules", () => {
        expect(parsed.errors).toEqual([]);
        expect(parsed.warnings).toEqual([]);
        expect(parsed.totals.legend).toBe(1);
        expect(parsed.totals.champion).toBe(1);
        expect(parsed.totals.mainDeck + parsed.totals.champion).toBe(40);
        expect(parsed.totals.battlefields).toBe(3);
        expect(parsed.totals.runes).toBe(12);
        expect(
          validateDeck(parsed, { format: "standard-constructed" }),
        ).toEqual({ valid: true, reasons: [] });
      });
    });
  }
});
