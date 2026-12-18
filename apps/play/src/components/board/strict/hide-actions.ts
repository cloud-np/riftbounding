/**
 * 811.1.b Hide affordances: is this hand card hideable now, and if not, why?
 *
 * The rules layer owns the legal answer (`LegalIntents.hideable`, built from `hideLocations`
 * and `planHide` in `@rift/rules`). `strictExplainIllegal` is the same verdict the write path
 * uses, so a disabled "Hide" action and a rejected Hide report the same code/rule.
 */
import { strictExplainIllegal } from "@rift/engine";
import { rulesReasonText, type Translator } from "@rift/i18n";
import type { LegalIntents, Room, Verdict } from "@rift/protocol";

import type { GameActionIntent } from "../slot-types";

export interface HideReason {
  code: string;
  rule?: string | null;
  detail?: string | null;
}

export interface HideAvailability {
  /** Battlefields where `rules_play { hide:true }` would succeed right now. */
  locations: string[];
  canHide: boolean;
  /** Why Hide is unavailable (only set when `canHide` is false). */
  reason?: HideReason;
}

/** Battlefield zones that exist in this room (including an active shared Baron Pit). */
export function battlefieldZonesOf(room: Room): string[] {
  const zones = new Set<string>();
  for (const player of room.players) {
    for (const key of Object.keys(player.board ?? {})) {
      if (/^battlefield/.test(key)) zones.add(key);
    }
  }
  if (room.sharedBattlefieldToken?.active) zones.add("battlefieldToken");
  return [...zones];
}

function reasonOf(verdict: Verdict): HideReason | undefined {
  return verdict.ok
    ? undefined
    : { code: verdict.code, rule: verdict.rule, detail: verdict.detail };
}

/**
 * The legal Hide locations for `cardId`, or the reason none exist.
 *
 * `legal` is the board's already-computed strict view. If it has no entry, the same
 * `rules_play { hide:true }` verdict is asked directly: first without a location (turn/phase/
 * permission/cost checks), then once per battlefield to distinguish "no battlefield you
 * control" (422.1) from "Facedown Zone full" (107.3.b) and "can't pay [A]" (357.1).
 */
export function hideAvailability(
  room: Room,
  actorId: string,
  cardId: string,
  legal: LegalIntents | null | undefined,
): HideAvailability {
  const locations = legal?.hideable?.find((entry) => entry.cardId === cardId)?.locations ?? [];
  if (locations.length > 0) return { locations: [...locations], canHide: true };
  // Sandbox rooms have no rules state to explain against; the caller keeps the manual Hide.
  if (!room.rules) return { locations: [], canHide: true };

  const base = strictExplainIllegal(room, actorId, {
    type: "rules_play",
    cardId,
    hide: true,
  });
  if (!base.ok && base.code !== "invalid_location") {
    const reason = reasonOf(base);
    return { locations: [], canHide: false, ...(reason ? { reason } : {}) };
  }

  const attempts = battlefieldZonesOf(room).map((zone) => ({
    zone,
    verdict: strictExplainIllegal(room, actorId, {
      type: "rules_play",
      cardId,
      hide: true,
      location: zone,
    }),
  }));
  const failed = attempts.filter((attempt) => !attempt.verdict.ok);
  // 357.1: the [A] is the most actionable reason, even if another battlefield is also invalid.
  const payment = failed.find(
    (attempt) => !attempt.verdict.ok && attempt.verdict.code === "insufficient_resources",
  );
  const full = failed.find((attempt) => !attempt.verdict.ok && attempt.verdict.rule === "107.3.b");
  const uncontrolled = failed.find(
    (attempt) => !attempt.verdict.ok && attempt.verdict.rule === "422.1",
  );
  const verdict =
    payment?.verdict ?? full?.verdict ?? uncontrolled?.verdict ?? failed[0]?.verdict ?? base;
  const reason = reasonOf(verdict);
  return { locations: [], canHide: false, ...(reason ? { reason } : {}) };
}

/** Player-facing sentence for a disabled Hide action (reuses the strict rejection strings). */
export function hideReasonText(t: Translator, availability: HideAvailability): string | undefined {
  const reason = availability.reason;
  if (!reason) return undefined;
  if (reason.code === "insufficient_resources") {
    return t("rules.ui.hideCannotPay") ?? rulesReasonText(t, reason.code, reason.rule);
  }
  if (reason.rule === "107.3.b")
    return t("rules.ui.hideZoneFull") ?? rulesReasonText(t, reason.code, reason.rule);
  if (reason.rule === "422.1")
    return t("rules.ui.hideNoBattlefield") ?? rulesReasonText(t, reason.code, reason.rule);
  if (reason.rule === "811.1.b" && reason.code === "invalid_location") {
    return t("rules.ui.hideNoBattlefield") ?? rulesReasonText(t, reason.code, reason.rule);
  }
  return rulesReasonText(t, reason.code, reason.rule);
}

/** The full Hidden reminder used as the enabled Hide tooltip. */
export function hideTooltip(t: Translator): string {
  return (
    t("rules.ui.hideTooltip") ??
    "Hidden — pay [A] to place this card facedown at a battlefield you control. On a later turn, play it from there for [0]."
  );
}

export type HideAction =
  | { kind: "hide"; location: string }
  | { kind: "target"; locations: string[] }
  | { kind: "unavailable" };

/** One legal battlefield hides immediately; several start the targeting mode. */
export function resolveHideAction(
  legal: LegalIntents | null | undefined,
  cardId: string,
): HideAction {
  const locations = legal?.hideable?.find((entry) => entry.cardId === cardId)?.locations ?? [];
  if (locations.length === 0) return { kind: "unavailable" };
  if (locations.length === 1) return { kind: "hide", location: locations[0]! };
  return { kind: "target", locations: [...locations] };
}

/** 811.1.b is sent as the natural `move_card` gesture; the engine translates it to `rules_play`. */
export function hideIntent(cardId: string, from: string, location: string): GameActionIntent {
  return {
    type: "move_card",
    from,
    to: location,
    cardId,
    asHidden: true,
  } as GameActionIntent;
}
