/**
 * Static evaluation of a strict `Room` from one player's perspective ("low" bot).
 *
 * Pure and read-only: it only reads the room (a redacted bot view is fine; opponent hidden
 * cards are never consulted, only public zones and hand/deck sizes). Higher is better for
 * `botId`. Priority order encoded by the weights: win/loss >> points >> conquering/holding
 * battlefields >> might at battlefields >> board presence >> hand >> resource efficiency.
 */
import type { Room } from "@rift/protocol";
import { battlefieldController, effectiveMight, unitsPresentAt, type RulesHost } from "@rift/rules";

/** Weights, all in "centi-points" so one scored point is `W_POINT`. */
export const WEIGHTS = {
  /** Terminal win (+) / loss (-). Dominates every other term. */
  TERMINAL: 1_000_000,
  /** Per point of score difference (bot - opponents). The heaviest non-terminal term. */
  POINT: 1000,
  /** Extra convexity: bonus per (score^2 / victory) so the last points matter more. */
  POINT_NEAR_WIN: 400,
  /** Bot controls a battlefield (190): it Holds it next Beginning Phase and keeps conquering. */
  CONTROL: 350,
  /** Opponent controls a battlefield: mirrored threat (their hold point / my lost conquer). */
  CONTROL_OPPONENT: 300,
  /** Pending Hold point: bot controls a battlefield it has not scored this turn. */
  PENDING_HOLD: 250,
  /** Same, for an opponent-controlled battlefield (their pending Hold). */
  PENDING_HOLD_OPPONENT: 200,
  /** Bot has a unit on a battlefield nobody controls: it conquers by prevailing. */
  CONQUER_CHANCE: 150,
  /** Per point of (clamped) might advantage at a battlefield. */
  BF_MIGHT_EDGE: 30,
  /** Clamp for the might advantage at one battlefield. */
  BF_MIGHT_CLAMP: 6,
  /** Opponent-controlled battlefield where bot already has at least equal might: a live threat. */
  THREAT_ON_OPPONENT: 120,
  /** Mirror: bot-controlled battlefield where the opponent has more might. */
  THREAT_FROM_OPPONENT: 120,
  /** Per unit on the board (base or battlefield). */
  UNIT: 60,
  /** Per point of effective might on the board. */
  MIGHT: 20,
  /** Opponent board is weighted by this fraction of the bot's. */
  OPPONENT_BOARD_FACTOR: 0.8,
  /** Per card in the bot's hand (card advantage). */
  HAND: 35,
  /** Per card in an opponent's hand. */
  HAND_OPPONENT: 20,
  /** Per ready rune / floating energy left unspent while it is the bot's own turn. */
  IDLE_RESOURCE: 15,
  /** Per rune kept in the rune area (recycling one for power is not free). */
  RUNE: 40,
  /** Action-level penalty (search) per unspent energy when passing / ending the turn. */
  PASS_WASTE: 25,
} as const;

function battlefieldZones(room: Room, host: RulesHost): string[] {
  return host.battlefieldZones(room) as string[];
}

function opponentsOf(room: Room, host: RulesHost, botId: string): string[] {
  return host.activePlayerIds(room).filter((id) => id !== botId);
}

function boardUnits(room: Room, host: RulesHost, playerId: string): { count: number; might: number } {
  let count = 0;
  let might = 0;
  const zones = ["base", ...battlefieldZones(room, host)];
  for (const zone of zones) {
    for (const unit of unitsPresentAt(room, host, zone, playerId)) {
      count += 1;
      might += Math.max(0, effectiveMight(room, unit.id, host));
    }
  }
  return { count, might };
}

/** Unspent resources: ready runes plus pooled energy/power and floating energy. */
export function unspentEnergy(room: Room, botId: string): number {
  const board = room.players.find((player) => player.id === botId)?.board;
  if (!board) return 0;
  const ready = board.runeArea.filter((card) => !card.exhausted).length;
  const pool = room.rules?.pools[botId];
  const power = Object.values(pool?.power ?? {}).reduce((sum, amount) => sum + (amount ?? 0), 0);
  return ready + (pool?.energy ?? 0) + power + Math.max(0, board.floatingEnergy ?? 0);
}

/** Terminal value for `botId`, or null when the game is not over. */
export function terminalValue(room: Room, botId: string): number | null {
  const outcome = room.gameOutcome;
  if (!outcome) return null;
  return outcome.winnerPlayerIds.includes(botId) ? WEIGHTS.TERMINAL : -WEIGHTS.TERMINAL;
}

/** Static evaluation of `room` for `botId` (higher is better). */
export function evaluateRoom(room: Room, botId: string, host: RulesHost): number {
  const terminal = terminalValue(room, botId);
  if (terminal !== null) return terminal;
  const rules = room.rules;
  if (!rules) return 0;
  const opponents = opponentsOf(room, host, botId);
  let value = 0;

  // 1. Points (heaviest): difference to the best opponent, plus convexity toward victory.
  const victory = Math.max(1, host.victoryScore(room));
  const mine = host.score(room, botId);
  const best = opponents.reduce((top, id) => Math.max(top, host.score(room, id)), 0);
  value += (mine - best) * WEIGHTS.POINT;
  value += ((mine * mine - best * best) / victory) * WEIGHTS.POINT_NEAR_WIN;

  // 2/3/4. Battlefields: control, pending scoring, might edge and threats.
  const scoredByBot = new Set(rules.scoredThisTurn[botId] ?? []);
  for (const zone of battlefieldZones(room, host)) {
    const controller = battlefieldController(room, zone, host);
    const myMight = unitsPresentAt(room, host, zone, botId).reduce(
      (sum, unit) => sum + Math.max(0, effectiveMight(room, unit.id, host)),
      0,
    );
    let theirMight = 0;
    for (const id of opponents) {
      theirMight += unitsPresentAt(room, host, zone, id).reduce(
        (sum, unit) => sum + Math.max(0, effectiveMight(room, unit.id, host)),
        0,
      );
    }
    const edge = Math.max(-WEIGHTS.BF_MIGHT_CLAMP, Math.min(WEIGHTS.BF_MIGHT_CLAMP, myMight - theirMight));
    value += edge * WEIGHTS.BF_MIGHT_EDGE;

    if (controller === botId) {
      value += WEIGHTS.CONTROL;
      if (!scoredByBot.has(zone as never)) value += WEIGHTS.PENDING_HOLD;
      if (theirMight > myMight) value -= WEIGHTS.THREAT_FROM_OPPONENT;
    } else if (controller !== null) {
      value -= WEIGHTS.CONTROL_OPPONENT;
      const theirScored = new Set(rules.scoredThisTurn[controller] ?? []);
      if (!theirScored.has(zone as never)) value -= WEIGHTS.PENDING_HOLD_OPPONENT;
      if (myMight > 0 && myMight >= theirMight) value += WEIGHTS.THREAT_ON_OPPONENT;
    } else if (myMight > 0 && theirMight === 0) {
      value += WEIGHTS.CONQUER_CHANCE;
    }
  }

  // 5. Board presence.
  const myBoard = boardUnits(room, host, botId);
  value += myBoard.count * WEIGHTS.UNIT + myBoard.might * WEIGHTS.MIGHT;
  for (const id of opponents) {
    const theirs = boardUnits(room, host, id);
    value -= (theirs.count * WEIGHTS.UNIT + theirs.might * WEIGHTS.MIGHT) * WEIGHTS.OPPONENT_BOARD_FACTOR;
  }

  // 6. Cards in hand (opponent hand size is public even when the cards are redacted).
  const handOf = (id: string) => room.players.find((player) => player.id === id)?.board?.hand.length ?? 0;
  value += handOf(botId) * WEIGHTS.HAND;
  for (const id of opponents) value -= handOf(id) * WEIGHTS.HAND_OPPONENT;

  const runes = room.players.find((player) => player.id === botId)?.board?.runeArea.length ?? 0;
  value += runes * WEIGHTS.RUNE;

  // 7. Resource efficiency: idle resources during the bot's own turn are slightly bad.
  if (rules.turn.player === botId) value -= unspentEnergy(room, botId) * WEIGHTS.IDLE_RESOURCE;

  return value;
}
