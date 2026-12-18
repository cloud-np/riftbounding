/**
 * Public picker: `pickAiAction` (difficulty-dispatched). Pure TS, no timers/IO; the only clock
 * is the optional injected `now` (wall-clock cap for the "low" search).
 *
 * `view` must be the bot seat's redacted view in live play. Every returned intent is legal for
 * the seat: "low" only returns intents it has successfully simulated from `legalIntents`; on
 * any failure it falls back to the shared random picker.
 */
import type { Room, RulesIntent } from "@rift/protocol";
import { createEngineRulesHost } from "@rift/engine";
import { pickRandomAction, whoMayAct, type RulesContext } from "@rift/rules";
import { DEFAULT_NODE_BUDGET, searchBestIntent } from "./search";

export type AiDifficulty = "random" | "low" | "medium" | "high";

export interface PickAiOptions {
  difficulty: AiDifficulty;
  /** Injected seeded PRNG; the only source of randomness. */
  random: () => number;
  /** Max simulated intents for "low" (default 300). */
  nodeBudget?: number;
  /** Optional wall-clock cap for "low", measured with `now`. */
  timeBudgetMs?: number;
  now?: () => number;
}

export interface PickAiResult {
  intent: RulesIntent | null;
  /** Simulated nodes spent (0 for the random picker). */
  nodes: number;
  /** True when "low" fell back to the random picker. */
  fellBack: boolean;
}

function readContext(room: Room): RulesContext {
  return { now: room.updatedAt ?? 0, rng: () => 0, mode: room.roomMode ?? "multiplayer" };
}

/** Like `pickAiAction` but also reports search statistics (benchmarks / diagnostics). */
export function pickAiActionDetailed(view: Room, botId: string, opts: PickAiOptions): PickAiResult {
  if (view.rulesMode !== "strict" || view.phase !== "in_game" || !view.rules || view.gameOutcome) {
    return { intent: null, nodes: 0, fellBack: false };
  }
  const who = whoMayAct(view);
  if (who.kind === "none" || who.player !== botId) return { intent: null, nodes: 0, fellBack: false };

  const ctx = readContext(view);
  let host;
  try {
    host = createEngineRulesHost(ctx);
  } catch {
    return { intent: null, nodes: 0, fellBack: false };
  }
  const fallback = (nodes: number, fellBack: boolean): PickAiResult => {
    let intent: RulesIntent | null = null;
    try {
      intent = pickRandomAction(view, botId, host, opts.random);
    } catch {
      intent = null;
    }
    return { intent, nodes, fellBack };
  };

  if (opts.difficulty !== "low") return fallback(0, false);
  try {
    const result = searchBestIntent(view, botId, host, ctx, {
      random: opts.random,
      nodeBudget: opts.nodeBudget ?? DEFAULT_NODE_BUDGET,
      ...(opts.timeBudgetMs !== undefined ? { timeBudgetMs: opts.timeBudgetMs } : {}),
      ...(opts.now ? { now: opts.now } : {}),
    });
    if (result.intent) return { intent: result.intent, nodes: result.nodes, fellBack: false };
    return fallback(result.nodes, true);
  } catch {
    return fallback(0, true);
  }
}

/**
 * One legal intent for `botId`, or `null` when the bot cannot act.
 * "random" / "medium" / "high" use the random picker (medium/high are placeholders); "low"
 * uses the eval-based shallow search.
 */
export function pickAiAction(view: Room, botId: string, opts: PickAiOptions): RulesIntent | null {
  return pickAiActionDetailed(view, botId, opts).intent;
}
