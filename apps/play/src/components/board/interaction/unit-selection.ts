/**
 * Client-local multi-unit selection for one group Standard Move (rules 144.3).
 *
 * This module is deliberately pure: the interaction provider owns the React state, while these
 * helpers decide what can be selected, which battlefields the whole group may move to, and the
 * wire intents a click/drop produces in sandbox and strict rooms.
 */
import type { CardInstance, LegalMove, RoomPlayer, Zone } from "@rift/protocol";

import type { GameActionIntent } from "../slot-types";

export const BATTLEFIELD_MOVE_ZONES = [
  "battlefieldA",
  "battlefieldB",
  "battlefieldC",
  "battlefieldToken",
] as const;

export type BattlefieldMoveZone = (typeof BATTLEFIELD_MOVE_ZONES)[number];

const MOVE_SOURCE_ZONES: readonly Zone[] = [
  "base",
  "battlefieldA",
  "battlefieldB",
  "battlefieldC",
  "battlefieldToken",
];

export interface SelectedUnitEntry {
  card: CardInstance;
  zone: Zone;
}

function isUnitCard(card: CardInstance | null | undefined): boolean {
  return !!card?.type && /unit/i.test(card.type);
}

export function isGroupSelectableUnit(
  card: CardInstance | null | undefined,
  zone: string,
  owner: "self" | "opponent",
): boolean {
  if (owner !== "self" || !card || card.hidden || card.exhausted) return false;
  if (!isUnitCard(card)) return false;
  return zone === "base" || zone.startsWith("battlefield");
}

/** Insertion order is selection order: the badge shows 1, 2, 3… and Set re-adds move to the end. */
export function toggleUnitSelection(
  current: ReadonlySet<string>,
  cardId: string,
): ReadonlySet<string> {
  const next = new Set(current);
  if (next.has(cardId)) next.delete(cardId);
  else next.add(cardId);
  return next;
}

export function selectedUnitsOnBoard(
  player: RoomPlayer | undefined,
  selected: ReadonlySet<string>,
): SelectedUnitEntry[] {
  if (!player?.board || selected.size === 0) return [];
  const byId = new Map<string, SelectedUnitEntry>();
  for (const zone of MOVE_SOURCE_ZONES) {
    const cards = (player.board[zone] as CardInstance[] | undefined) ?? [];
    for (const card of cards) {
      if (!selected.has(card.id)) continue;
      if (!isUnitCard(card) || card.hidden) continue;
      byId.set(card.id, { card, zone });
    }
  }
  // Preserve selection order (badge numbers + the order the group is sent/stacked).
  const entries: SelectedUnitEntry[] = [];
  for (const id of selected) {
    const entry = byId.get(id);
    if (entry) entries.push(entry);
  }
  return entries;
}

/** Battlefields every selected unit can reach together (strict `legalIntents.moves`). */
export function groupMoveDestinations(
  moves: readonly LegalMove[] | null | undefined,
  selectedIds: readonly string[],
): Set<string> {
  const destinations = new Set<string>();
  if (!moves || selectedIds.length === 0) return destinations;
  const selected = new Set(selectedIds);
  for (const move of moves) {
    if (!BATTLEFIELD_MOVE_ZONES.includes(move.to as BattlefieldMoveZone)) continue;
    let coversGroup = true;
    for (const id of selected) {
      if (!move.unitIds.includes(id)) {
        coversGroup = false;
        break;
      }
    }
    if (coversGroup) destinations.add(move.to);
  }
  return destinations;
}

/** One `move_card` per unit, in selection order (sandbox engine actions are single-card). */
export function groupMoveIntents(
  entries: readonly SelectedUnitEntry[],
  to: Zone,
): GameActionIntent[] {
  return entries.map(
    ({ card, zone }) =>
      ({
        type: "move_card",
        from: zone,
        to,
        cardId: card.id,
      }) as GameActionIntent,
  );
}

/** Strict rooms take one `move_card` gesture carrying every selected id; the engine maps it to `rules_move`. */
export function groupMoveGesture(
  entries: readonly SelectedUnitEntry[],
  to: Zone,
): GameActionIntent | null {
  const first = entries[0];
  if (!first) return null;
  if (entries.length === 1) {
    return { type: "move_card", from: first.zone, to, cardId: first.card.id } as GameActionIntent;
  }
  return {
    type: "move_card",
    from: first.zone,
    to,
    cardId: first.card.id,
    cardIds: entries.map((entry) => entry.card.id),
  } as GameActionIntent;
}

export function selectionHintText(count: number): string {
  const units = `${count} unit${count === 1 ? "" : "s"} selected`;
  return `${units} — drag or click a battlefield to move`;
}
