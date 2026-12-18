import { describe, expect, it } from "vitest";
import type { PlayerBoard, Room, RulesState } from "@rift/protocol";

import {
  SHOWDOWN_BEGIN_SOUND,
  SHOWDOWN_RESOLVE_SOUND,
  createShowdownSoundTrigger,
  deriveShowdownSoundEvents,
} from "../deriveShowdownSound";

function board(extra: Partial<PlayerBoard> = {}): PlayerBoard {
  return {
    score: 0,
    floatingEnergy: 0,
    floatingPower: 0,
    deck: [],
    hand: [],
    handRevealToOpponent: false,
    base: [],
    trash: [],
    banished: [],
    battlefieldA: [],
    battlefieldB: [],
    battlefieldC: [],
    battlefieldToken: [],
    champion: [],
    legend: [],
    runeDeck: [],
    runeArea: [],
    deckPeek: { cardIds: [], revealedCardIds: [] },
    ...extra,
  };
}

function room(extra: Partial<Room> = {}): Room {
  return {
    roomCode: "AB12CD",
    createdAt: 0,
    updatedAt: 0,
    phase: "in_game",
    players: [
      { id: "p1", seat: 0, name: "p1", joinedAt: 0, board: board() },
      { id: "p2", seat: 1, name: "p2", joinedAt: 0, board: board() },
    ],
    log: [],
    chainEntries: [],
    chainResolveVotes: [],
    ...extra,
  };
}

function strictRules(
  extra: {
    showdown?: RulesState["showdown"];
    combat?: RulesState["combat"];
    turnNumber?: number;
  } = {},
): RulesState {
  return {
    version: 1,
    turn: { player: "p1", number: extra.turnNumber ?? 3, phase: "main" },
    priority: "p1",
    focus: null,
    passes: [],
    chain: [],
    showdown: extra.showdown ?? null,
    combat: extra.combat ?? null,
    contested: {},
    staged: { showdowns: [], combats: [] },
    tasks: [],
    prompt: null,
    triggers: [],
    effects: [],
    objects: {},
    pools: {},
    scoredThisTurn: {},
    history: {},
    manual: null,
  } as RulesState;
}

const keys = (events: ReturnType<typeof deriveShowdownSoundEvents>) =>
  events.map((event) => event.key);

describe("deriveShowdownSoundEvents", () => {
  it("sandbox: begins on the assist and resolves when it clears", () => {
    const idle = room();
    const begin = room({
      pendingBattlefieldConquerAssist: {
        zone: "battlefieldA",
        attackerPlayerId: "p1",
        defenderPlayerId: "p2",
        stage: "attacker_focus",
      },
    });
    const response = room({
      pendingBattlefieldConquerAssist: {
        zone: "battlefieldA",
        attackerPlayerId: "p1",
        defenderPlayerId: "p2",
        stage: "defender_response",
      },
    });
    const resolved = room({ pendingBattlefieldConquerAssist: undefined });

    expect(keys(deriveShowdownSoundEvents(idle, begin))).toEqual([SHOWDOWN_BEGIN_SOUND]);
    // Stage changes are the same showdown, not a new event.
    expect(deriveShowdownSoundEvents(begin, response)).toEqual([]);
    expect(deriveShowdownSoundEvents(response, response)).toEqual([]);
    expect(keys(deriveShowdownSoundEvents(response, resolved))).toEqual([SHOWDOWN_RESOLVE_SOUND]);
    expect(deriveShowdownSoundEvents(resolved, resolved)).toEqual([]);
  });

  it("strict: showdown → combat on the same battlefield is one event; combat end resolves", () => {
    const idle = room({ rules: strictRules({ turnNumber: 4 }) });
    const showdown = room({
      rules: strictRules({
        turnNumber: 4,
        showdown: { battlefield: "battlefieldA", kind: "non_combat", startedBy: "p1" },
      }),
    });
    const combat = room({
      rules: strictRules({
        turnNumber: 4,
        combat: { battlefield: "battlefieldA", attacker: "p1", defender: "p2", step: "showdown" },
      }),
    });
    const damage = room({
      rules: strictRules({
        turnNumber: 4,
        combat: { battlefield: "battlefieldA", attacker: "p1", defender: "p2", step: "damage" },
      }),
    });
    const resolved = room({ rules: strictRules({ turnNumber: 4 }) });

    expect(keys(deriveShowdownSoundEvents(idle, showdown))).toEqual([SHOWDOWN_BEGIN_SOUND]);
    expect(deriveShowdownSoundEvents(showdown, combat)).toEqual([]);
    expect(deriveShowdownSoundEvents(combat, damage)).toEqual([]);
    expect(keys(deriveShowdownSoundEvents(damage, resolved))).toEqual([SHOWDOWN_RESOLVE_SOUND]);
    expect(deriveShowdownSoundEvents(resolved, resolved)).toEqual([]);
  });

  it("resolves the old showdown and begins the new one when the battlefield changes", () => {
    const first = room({
      rules: strictRules({
        showdown: { battlefield: "battlefieldA", kind: "non_combat", startedBy: "p1" },
      }),
    });
    const second = room({
      rules: strictRules({
        showdown: { battlefield: "battlefieldB", kind: "non_combat", startedBy: "p1" },
      }),
    });
    expect(keys(deriveShowdownSoundEvents(first, second))).toEqual([
      SHOWDOWN_RESOLVE_SOUND,
      SHOWDOWN_BEGIN_SOUND,
    ]);
  });

  it("ignores the first snapshot and rooms outside an active game", () => {
    const active = room({
      pendingBattlefieldConquerAssist: {
        zone: "battlefieldA",
        attackerPlayerId: "p1",
        defenderPlayerId: "p2",
        stage: "attacker_focus",
      },
    });
    expect(deriveShowdownSoundEvents(null, active)).toEqual([]);
    expect(deriveShowdownSoundEvents(room({ phase: "lobby" }), active)).toEqual([]);
    expect(deriveShowdownSoundEvents(active, room({ phase: "lobby" }))).toEqual([]);
  });

  it("fires once when optimistic + authoritative snapshots repeat the transition", () => {
    let now = 1000;
    const trigger = createShowdownSoundTrigger({ now: () => now, dedupeMs: 1500 });
    const idle = room();
    const begin = room({
      pendingBattlefieldConquerAssist: {
        zone: "battlefieldA",
        attackerPlayerId: "p1",
        defenderPlayerId: "p2",
        stage: "attacker_focus",
      },
    });

    expect(keys(trigger.update(idle, begin))).toEqual([SHOWDOWN_BEGIN_SOUND]);
    now += 250;
    // Same event arriving again (optimistic then authoritative) does not replay.
    expect(trigger.update(idle, begin)).toEqual([]);
    now += 2000;
    expect(keys(trigger.update(idle, begin))).toEqual([SHOWDOWN_BEGIN_SOUND]);

    const resolved = room({ pendingBattlefieldConquerAssist: undefined });
    expect(keys(trigger.update(begin, resolved))).toEqual([SHOWDOWN_RESOLVE_SOUND]);
    expect(trigger.update(begin, resolved)).toEqual([]);
  });
});
