/**
 * Client-side card keyword checks.
 *
 * The board must not rely on the room instance carrying every catalog field: cards created from a
 * bare name/code (sandbox rooms, dev fixtures, older snapshots) may have no `keywords` array, and
 * a print can list a keyword only in its rules text. Fall back to the catalog and then to the
 * printed text, mirroring the engine's `hasHidden` (`@rift/cards` `hasKeyword` + the rules-text
 * parser), so `[Hidden]` cards like Guards! are always recognized.
 */
import { keywordsInText, resolveCard } from "@rift/cards";
import type { CardInstance } from "@rift/protocol";

function listsKeyword(keywords: readonly string[] | undefined, wanted: string): boolean {
  return (keywords ?? []).some((keyword) => keyword.trim().toLowerCase() === wanted);
}

export function cardHasKeyword(
  card: CardInstance | null | undefined,
  keyword: string,
): boolean {
  if (!card) return false;
  const wanted = keyword.trim().toLowerCase();
  if (!wanted) return false;
  if (listsKeyword(card.keywords, wanted)) return true;
  const printed = resolveCard(card.cardCode, card.name);
  if (listsKeyword(printed?.keywords, wanted)) return true;
  const text = card.text ?? printed?.text;
  return text ? keywordsInText(text).has(wanted) : false;
}

/** 811.1.b: does this card have the Hidden keyword? */
export function hasHiddenKeyword(card: CardInstance | null | undefined): boolean {
  return cardHasKeyword(card, "hidden");
}
