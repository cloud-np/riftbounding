import { isChampionUnit, type Card as CardDefinition } from "@rift/cards";

/** Log / history colour for a card name, by card type (champion units get their own tone). */
export const CARD_TYPE_COLORS = {
  unit: "#ffcf6e",
  champion: "#ff9f5a",
  spell: "#6fc3ff",
  gear: "#8fe3a2",
  rune: "#c9a2ff",
  legend: "#ff8597",
  battlefield: "#7ee0d2",
  other: "#f4fbff",
} as const;

export type CardTypeTone = keyof typeof CARD_TYPE_COLORS;

export function cardTypeTone(card: Pick<CardDefinition, "type"> | null | undefined): CardTypeTone {
  const type = (card?.type ?? "").toLowerCase();
  if (type.includes("legend")) return "legend";
  if (type.includes("battlefield")) return "battlefield";
  if (type.includes("rune")) return "rune";
  if (type.includes("spell")) return "spell";
  if (type.includes("gear") || type.includes("equipment")) return "gear";
  if (type.includes("champion")) return "champion";
  if (type.includes("unit")) {
    try {
      if (card && isChampionUnit(card as CardDefinition)) return "champion";
    } catch {
      /* partial catalog rows */
    }
    return "unit";
  }
  return "other";
}

export function cardTypeColor(card: Pick<CardDefinition, "type"> | null | undefined): string {
  return CARD_TYPE_COLORS[cardTypeTone(card)];
}
