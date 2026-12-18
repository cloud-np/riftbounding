/**
 * Shared, DOM-free core of the on-device practice bot: the worker runs this, and the hook can
 * run it inline when Web Workers are unavailable.
 */
import { pickAiAction } from "@rift/ai";
import type { BotDifficulty, Room, RulesIntent } from "@rift/protocol";

/** Simulated positions per decision (≈0.5–0.7 ms each on a desktop). */
export const BOT_NODE_BUDGET = 300;
/** Wall-clock cap so slow devices answer well inside the server's 8 s window. */
export const BOT_TIME_BUDGET_MS = 2500;

export interface BotDecisionJob {
  requestId: string;
  botId: string;
  difficulty: BotDifficulty;
  view: Room;
}

export interface BotDecisionResult {
  requestId: string;
  intent: RulesIntent | null;
  ms: number;
}

/** Stable 32-bit seed from the request id, so the same request always gets the same answer. */
export function seedFromRequestId(requestId: string): number {
  let hash = 2166136261;
  for (let index = 0; index < requestId.length; index += 1) {
    hash ^= requestId.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clock = (): number =>
  typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();

/** Pick the bot's move for one request. Never throws: `null` lets the server pick. */
export function decideBotAction(job: BotDecisionJob): BotDecisionResult {
  const started = clock();
  let intent: RulesIntent | null = null;
  try {
    intent = pickAiAction(job.view, job.botId, {
      difficulty: job.difficulty,
      random: mulberry32(seedFromRequestId(job.requestId)),
      nodeBudget: BOT_NODE_BUDGET,
      timeBudgetMs: BOT_TIME_BUDGET_MS,
      now: clock,
    });
  } catch {
    intent = null;
  }
  return { requestId: job.requestId, intent, ms: Math.round(clock() - started) };
}
