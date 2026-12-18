/**
 * @rift/cards — curated AI opponent decks (Proving Grounds box decks + current meta lists).
 *
 * `decklist` is plain deck-list text (`Legend:` / `Champion:` / `MainDeck:` / `Battlefields:` /
 * `Runes:` sections, `<count> <name> [CODE]` lines) accepted by `parseDeckText` and by the
 * room-creation `opponentDecklist` string.
 */

import aiDecksFile from "../data/ai-decks.json" with { type: "json" };

export type AiOpponentDeckGroup = "proving-grounds" | "meta";

export interface AiOpponentDeck {
  id: string;
  name: string;
  legend: string;
  archetype: string;
  group: AiOpponentDeckGroup;
  sourceUrl: string;
  sourceNote: string;
  decklist: string;
}

export const AI_OPPONENT_DECKS: readonly AiOpponentDeck[] = (
  aiDecksFile as unknown as { decks: AiOpponentDeck[] }
).decks;

export function listAiOpponentDecks(group?: AiOpponentDeckGroup): readonly AiOpponentDeck[] {
  return group ? AI_OPPONENT_DECKS.filter((deck) => deck.group === group) : AI_OPPONENT_DECKS;
}

export function getAiOpponentDeck(id: string): AiOpponentDeck | undefined {
  return AI_OPPONENT_DECKS.find((deck) => deck.id === id);
}
