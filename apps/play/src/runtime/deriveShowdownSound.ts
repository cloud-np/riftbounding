/**
 * Showdown sound triggers derived from consecutive rooms.
 *
 * Strict rooms expose the showdown/combat in `room.rules`; sandbox rooms use
 * `pendingBattlefieldConquerAssist`. Both are reduced to the same marker so a stage change
 * (focus → response → confirm) is not mistaken for a new showdown.
 *
 * `createShowdownSoundTrigger` dedupes the optimistic + authoritative copies of the same
 * transition, so each showdown plays its start/resolve cue once.
 */

import type { Room } from "@rift/protocol";
import type { SfxKey } from "./sound";

export const SHOWDOWN_BEGIN_SOUND: SfxKey = "showdown_begin";
export const SHOWDOWN_RESOLVE_SOUND: SfxKey = "showdown_resolve";

export interface ShowdownSoundEvent {
  key: SfxKey;
  battlefield: string;
  /** Stable across optimistic/authoritative snapshots of the same transition. */
  dedupeKey: string;
}

interface ShowdownMarker {
  battlefield: string;
  actorId?: string;
  turn?: number;
}

function strictMarker(room: Room): ShowdownMarker | null {
  const rules = room.rules;
  if (!rules) return null;
  const combat = rules.combat;
  if (combat) {
    return {
      battlefield: combat.battlefield,
      actorId: combat.attacker,
      turn: rules.turn?.number,
    };
  }
  const showdown = rules.showdown;
  if (showdown) {
    return {
      battlefield: showdown.battlefield,
      actorId: showdown.startedBy,
      turn: rules.turn?.number,
    };
  }
  return null;
}

function sandboxMarker(room: Room): ShowdownMarker | null {
  const assist = room.pendingBattlefieldConquerAssist;
  if (!assist) return null;
  return {
    battlefield: assist.zone,
    actorId: assist.attackerPlayerId,
    turn: assist.turnNumber ?? room.turnNumber,
  };
}

function showdownMarker(room: Room): ShowdownMarker | null {
  return room.rules ? strictMarker(room) : sandboxMarker(room);
}

function event(type: "begin" | "resolve", marker: ShowdownMarker): ShowdownSoundEvent {
  const key = type === "begin" ? SHOWDOWN_BEGIN_SOUND : SHOWDOWN_RESOLVE_SOUND;
  return {
    key,
    battlefield: marker.battlefield,
    dedupeKey: `${key}:${marker.battlefield}:${marker.actorId ?? "-"}:${marker.turn ?? "-"}`,
  };
}

/** Pure room diff: returns the cues for a showdown transition (none for identical rooms). */
export function deriveShowdownSoundEvents(
  previous: Room | null,
  current: Room,
): ShowdownSoundEvent[] {
  if (!previous || previous.phase !== "in_game" || current.phase !== "in_game") return [];
  const before = showdownMarker(previous);
  const after = showdownMarker(current);
  if (!before && !after) return [];
  if (!before && after) return [event("begin", after)];
  if (before && !after) return [event("resolve", before)];
  if (before && after && before.battlefield !== after.battlefield) {
    return [event("resolve", before), event("begin", after)];
  }
  return [];
}

export interface ShowdownSoundTrigger {
  /** Feed consecutive rooms; returns only cues that have not fired recently. */
  update(previous: Room | null, current: Room): ShowdownSoundEvent[];
}

export function createShowdownSoundTrigger(
  options: { now?: () => number; dedupeMs?: number } = {},
): ShowdownSoundTrigger {
  const now = options.now ?? (() => Date.now());
  const dedupeMs = options.dedupeMs ?? 1500;
  const seen = new Map<string, number>();
  return {
    update(previous, current) {
      const events = deriveShowdownSoundEvents(previous, current);
      const fired: ShowdownSoundEvent[] = [];
      for (const cue of events) {
        const at = now();
        const last = seen.get(cue.dedupeKey);
        if (last !== undefined && at - last < dedupeMs) continue;
        seen.set(cue.dedupeKey, at);
        fired.push(cue);
      }
      return fired;
    },
  };
}
