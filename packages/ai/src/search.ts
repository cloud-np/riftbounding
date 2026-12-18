/**
 * "low" difficulty: eval-based shallow lookahead with value backup.
 *
 * Shape: the bot enumerates its legal intents, simulates each with `applyRulesIntent` (which
 * clones the room, so the view is never mutated), resolves any opponent window with a cheap
 * model, and backs values up: max at the bot's own decision nodes. The top `BEAM` children of
 * a node are re-expanded one level deeper (up to `MAX_DEPTH` own actions) while a hard node
 * budget (one node = one applied intent) and an optional wall-clock cap allow it.
 *
 * Opponent model (their seat in the bot's redacted view has hidden cards, so none are
 * consulted): the opponent answers prompts with the shared picker, closes manual windows and
 * passes priority/focus; if they would have to take a Main-phase action (their own turn) the
 * line is cut and evaluated statically.
 *
 * Deterministic for the same (view, `random` stream, nodeBudget): all tie-breaks and sampling
 * use the injected `random`; `now` only ever shortens the search when a time cap is given.
 */
import type { PromptAnswer, Room, RulesIntent, ZoneSelector } from "@rift/protocol";
import {
  applyRulesIntent,
  legalIntents,
  mulberry32,
  pickPromptAnswer,
  whoMayAct,
  type RulesContext,
  type RulesHost,
} from "@rift/rules";
import { WEIGHTS, evaluateRoom, terminalValue, unspentEnergy } from "./eval";

/** Own actions searched within the current decision window. */
const MAX_DEPTH = 3;
/** Children re-expanded per node at depth 1 / deeper. */
const BEAM_ROOT = 4;
const BEAM_DEEP = 2;
/** Max candidate intents simulated at the root / deeper nodes. */
const CAP_ROOT = 40;
const CAP_DEEP = 14;
/** Max distinct prompt answers enumerated. */
const PROMPT_CAP = 8;
/** Max opponent responses chained when resolving a window. */
const MAX_OPPONENT_STEPS = 6;

export const DEFAULT_NODE_BUDGET = 300;

export interface SearchOptions {
  random: () => number;
  nodeBudget?: number;
  timeBudgetMs?: number;
  now?: () => number;
}

export interface SearchResult {
  intent: RulesIntent | null;
  nodes: number;
  /** Value of the chosen intent (for diagnostics). */
  value: number | null;
}

function randomIndex(random: () => number, length: number): number {
  const value = Math.floor(random() * length);
  return value < 0 ? 0 : value >= length ? length - 1 : value;
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const other = randomIndex(random, index + 1);
    const tmp = out[index]!;
    out[index] = out[other]!;
    out[other] = tmp;
  }
  return out;
}

/** Rune exhaust/recycle: pure resource preparation, free in depth terms (but chain-limited). */
function isResourceAction(intent: RulesIntent): boolean {
  return intent.type === "rules_activate" && intent.ability.startsWith("rune:");
}

/** Max consecutive resource actions explored in one line. */
const MAX_RESOURCE_CHAIN = 4;
/** Resource candidates always refined per node, regardless of their static value. */
const RESOURCE_BEAM = 2;

class Searcher {
  nodes = 0;
  private readonly started: number;
  private readonly simSeed: number;

  constructor(
    private readonly botId: string,
    private readonly host: RulesHost,
    private readonly baseCtx: RulesContext,
    private readonly options: SearchOptions,
    private readonly budget: number,
  ) {
    this.started = options.now ? options.now() : 0;
    this.simSeed = Math.floor(options.random() * 0x1_0000_0000) >>> 0;
  }

  exhausted(): boolean {
    if (this.nodes >= this.budget) return true;
    const { now, timeBudgetMs } = this.options;
    return !!now && timeBudgetMs !== undefined && now() - this.started > timeBudgetMs;
  }

  /** Apply one intent on a clone; null when it throws, is rejected or the budget is spent. */
  apply(room: Room, actor: string, intent: RulesIntent): Room | null {
    if (this.exhausted()) return null;
    this.nodes += 1;
    try {
      // Fresh, fixed-seed ctx per simulation: the same intent always plays out the same way.
      const ctx: RulesContext = { ...this.baseCtx, rng: mulberry32(this.simSeed ^ this.nodes) };
      const result = applyRulesIntent(room, actor, intent, ctx, this.host);
      return result.ok ? result.room : null;
    } catch {
      return null;
    }
  }

  /** Candidate intents of `actor` (the bot) in `room`. */
  candidates(room: Room, cap: number): RulesIntent[] {
    const { random } = this.options;
    const legal = legalIntents(room, this.botId, this.host);
    if (legal.prompt) return this.promptCandidates(legal.prompt, room);
    if (legal.canManualDone) return [{ type: "rules_manual_done" }];

    const out: RulesIntent[] = [];
    const plays = legal.playable ?? legal.playableCardIds.map((cardId) => ({ cardId, locations: [] as string[] }));
    for (const detail of plays) {
      if (detail.locations.length === 0) out.push({ type: "rules_play", cardId: detail.cardId });
      for (const location of detail.locations) {
        out.push({ type: "rules_play", cardId: detail.cardId, location: location as ZoneSelector });
      }
    }
    for (const hide of legal.hideable ?? []) {
      for (const location of hide.locations) {
        out.push({ type: "rules_play", cardId: hide.cardId, hide: true, location: location as ZoneSelector });
      }
    }
    // Runes of the same name are interchangeable: one candidate per (ability, rune name).
    const seenRunes = new Set<string>();
    const runeArea = room.players.find((player) => player.id === this.botId)?.board?.runeArea ?? [];
    for (const activatable of legal.activatable) {
      if (activatable.ability.startsWith("rune:")) {
        const name = runeArea.find((card) => card.id === activatable.objectId)?.name ?? activatable.objectId;
        const key = `${activatable.ability}|${name}`;
        if (seenRunes.has(key)) continue;
        seenRunes.add(key);
      }
      out.push({ type: "rules_activate", objectId: activatable.objectId, ability: activatable.ability });
    }
    for (const move of legal.moves) out.push({ type: "rules_move", unitIds: [...move.unitIds], to: move.to });
    // Passing is always a candidate when legal; at the cap it must survive truncation.
    const closers: RulesIntent[] = [];
    if (legal.canEndTurn) closers.push({ type: "rules_end_turn" });
    if (legal.canPass) closers.push({ type: "rules_pass" });
    const room_ = Math.max(0, cap - closers.length);
    const trimmed = out.length > room_ ? shuffled(out, random).slice(0, room_) : out;
    return [...trimmed, ...closers];
  }

  private promptCandidates(prompt: NonNullable<ReturnType<typeof legalIntents>["prompt"]>, room: Room): RulesIntent[] {
    const { random } = this.options;
    const answers: PromptAnswer[] = [];
    const seen = new Set<string>();
    const push = (answer: PromptAnswer | null) => {
      if (!answer) return;
      const key = JSON.stringify(answer);
      if (seen.has(key)) return;
      seen.add(key);
      answers.push(answer);
    };
    const probe = pickPromptAnswer(prompt, room, random);
    push(probe);
    // A plain single-pick option prompt: enumerate each option (the probe shape proves the
    // answer is just `{ optionIds }`); anything richer falls back to sampled answers.
    const plain =
      probe && Object.keys(probe).length === 1 && probe.optionIds?.length === 1 && (prompt.options?.length ?? 0) > 0;
    if (plain) {
      for (const option of prompt.options ?? []) {
        if (option.disabled) continue;
        push({ optionIds: [option.id] });
        if (answers.length >= PROMPT_CAP) break;
      }
    } else {
      for (let attempt = 0; attempt < PROMPT_CAP && answers.length < 3; attempt += 1) {
        push(pickPromptAnswer(prompt, room, random));
      }
    }
    return answers.map((answer) => ({ type: "rules_choose", promptId: prompt.id, answer }));
  }

  /** The cheap opponent model: one forced/passive response for `player`, or null to stop. */
  private opponentResponse(room: Room, player: string): RulesIntent | null {
    const legal = legalIntents(room, player, this.host);
    if (legal.prompt) {
      const answer = pickPromptAnswer(legal.prompt, room, this.options.random);
      return answer ? { type: "rules_choose", promptId: legal.prompt.id, answer } : null;
    }
    if (legal.canManualDone) return { type: "rules_manual_done" };
    if (legal.canPass) return { type: "rules_pass" };
    return null;
  }

  /**
   * Advance `room` until the bot must decide again, the game ends, or the opponent would have
   * to take a real action. Returns the settled room (never null: failures keep the last state).
   */
  settle(room: Room): Room {
    let current = room;
    for (let step = 0; step < MAX_OPPONENT_STEPS; step += 1) {
      if (current.gameOutcome) return current;
      const who = whoMayAct(current);
      if (who.kind === "none" || who.player === this.botId) return current;
      const intent = this.opponentResponse(current, who.player);
      if (!intent) return current;
      const next = this.apply(current, who.player, intent);
      if (!next) return current;
      current = next;
    }
    return current;
  }

  private waste(room: Room, intent: RulesIntent): number {
    return intent.type === "rules_end_turn" || intent.type === "rules_pass"
      ? unspentEnergy(room, this.botId) * WEIGHTS.PASS_WASTE
      : 0;
  }

  /**
   * Value (for the bot) of taking `intent` in `room`, searching `depth` more own actions.
   * Resource actions do not consume depth (`chain` counts consecutive ones).
   */
  private childValue(room: Room, intent: RulesIntent, depth: number, chain: number): number | null {
    const applied = this.apply(room, this.botId, intent);
    if (!applied) return null;
    const settled = this.settle(applied);
    const terminal = terminalValue(settled, this.botId);
    if (terminal !== null) return terminal;
    const base = evaluateRoom(settled, this.botId, this.host) - this.waste(room, intent);
    const resource = isResourceAction(intent);
    if (resource ? chain >= MAX_RESOURCE_CHAIN : depth <= 1) return base;
    const who = whoMayAct(settled);
    if (who.kind === "none" || who.player !== this.botId) return base;
    // The bot decides again (same window): refine with another own action.
    const deeper = resource
      ? this.expand(settled, depth, chain + 1)
      : this.expand(settled, depth - 1, 0);
    return deeper === null ? base : Math.max(base, deeper);
  }

  private scoreChildren(room: Room, cap: number, chain: number) {
    const scored: Array<{ intent: RulesIntent; value: number }> = [];
    for (const intent of this.candidates(room, cap)) {
      const value = this.childValue(room, intent, 1, chain);
      if (value !== null) scored.push({ intent, value });
    }
    return scored;
  }

  /** Children to re-expand: the best by value plus the first resource-preparation actions. */
  private beam(scored: Array<{ intent: RulesIntent; value: number }>, size: number) {
    const best = [...scored].sort((a, b) => b.value - a.value).slice(0, size);
    const resources = scored.filter((entry) => isResourceAction(entry.intent) && !best.includes(entry));
    return [...best, ...resources.slice(0, RESOURCE_BEAM)];
  }

  /** Backed-up value of the bot's decision node `room` (max over children), or null. */
  expand(room: Room, depth: number, chain: number): number | null {
    const scored = this.scoreChildren(room, CAP_DEEP, chain);
    if (scored.length === 0) return null;
    let best = Math.max(...scored.map((entry) => entry.value));
    if (depth > 1 || chain < MAX_RESOURCE_CHAIN) {
      for (const entry of this.beam(scored, BEAM_DEEP)) {
        if (this.exhausted()) break;
        const refined = this.childValue(room, entry.intent, depth, chain);
        if (refined !== null) best = Math.max(best, refined);
      }
    }
    return best;
  }

  /** Pick the best root intent. */
  choose(room: Room): SearchResult {
    const scored = this.scoreChildren(room, CAP_ROOT, 0);
    if (scored.length === 0) return { intent: null, nodes: this.nodes, value: null };
    // Refine the most promising roots with deeper own-action lookahead.
    for (const entry of this.beam(scored, BEAM_ROOT)) {
      if (this.exhausted()) break;
      const refined = this.childValue(room, entry.intent, MAX_DEPTH, 0);
      if (refined !== null) entry.value = Math.max(entry.value, refined);
    }
    const top = Math.max(...scored.map((entry) => entry.value));
    const tied = scored.filter((entry) => entry.value >= top - 1e-9);
    const pick = tied[randomIndex(this.options.random, tied.length)]!;
    return { intent: pick.intent, nodes: this.nodes, value: pick.value };
  }
}

/** Run the "low" search for `botId` (who must be the actor in `view`). */
export function searchBestIntent(
  view: Room,
  botId: string,
  host: RulesHost,
  baseCtx: RulesContext,
  options: SearchOptions,
): SearchResult {
  const searcher = new Searcher(botId, host, baseCtx, options, options.nodeBudget ?? DEFAULT_NODE_BUDGET);
  return searcher.choose(view);
}
