import { describe, expect, it } from "vitest";

import { listAiOpponentDecks } from "@rift/cards";

import { RANDOM_BOT_DECK, resolveBotDeck } from "../BotSetupDialog";

describe("resolveBotDeck", () => {
  const decks = listAiOpponentDecks();

  it("ships both Proving Grounds and meta decks", () => {
    expect(decks.some((deck) => deck.group === "proving-grounds")).toBe(true);
    expect(decks.some((deck) => deck.group === "meta")).toBe(true);
  });

  it("returns the chosen deck by id", () => {
    const target = decks[2]!;
    expect(resolveBotDeck(decks, target.id)?.id).toBe(target.id);
  });

  it("picks a deck for the random sentinel, clamped to the list", () => {
    expect(resolveBotDeck(decks, RANDOM_BOT_DECK, () => 0)?.id).toBe(decks[0]!.id);
    expect(resolveBotDeck(decks, RANDOM_BOT_DECK, () => 0.9999999)?.id).toBe(decks.at(-1)!.id);
  });

  it("returns null for unknown ids or no decks", () => {
    expect(resolveBotDeck(decks, "nope")).toBeNull();
    expect(resolveBotDeck([], RANDOM_BOT_DECK)).toBeNull();
  });
});
