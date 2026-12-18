import { describe, expect, it } from "vitest";
import type { Room, RulesIntent } from "@rift/protocol";
import { redactRoomForViewer } from "@rift/sync";
import { applyRulesIntent, mulberry32, whoMayAct } from "@rift/rules";
import { pickAiAction, pickAiActionDetailed, type AiDifficulty } from "../src";
import { newGame, selfplay } from "./harness";
import { aiPicker } from "./pickers";

/** Capture bot views along a short random-vs-random game (decisions where the bot must act). */
function sampleViews(seed: number, limit: number): Array<{ view: Room; seat: string; ctxNow: number }> {
  const out: Array<{ view: Room; seat: string; ctxNow: number }> = [];
  let count = 0;
  selfplay(seed, {
    maxTurns: 10,
    defaultPicker: (view, seat, random) => {
      count += 1;
      if (count % 5 === 0 && out.length < limit) out.push({ view, seat, ctxNow: 0 });
      return aiPicker("random")(view, seat, random);
    },
  });
  return out;
}

function legalByApplying(room: Room, seat: string, intent: RulesIntent): boolean {
  const { ctx, host } = newGame(1);
  const result = applyRulesIntent(room, seat, intent, { ...ctx, rng: mulberry32(1) }, host);
  return result.ok;
}

describe("pickAiAction", () => {
  const views = sampleViews(4, 12);

  it("sampled some decision views", () => {
    expect(views.length).toBeGreaterThan(3);
  });

  it.each(["random", "low", "medium", "high"] as AiDifficulty[])("%s returns an applicable intent and never mutates the view", (difficulty) => {
    for (const { view, seat } of views) {
      const before = JSON.stringify(view);
      const intent = pickAiAction(view, seat, { difficulty, random: mulberry32(11), nodeBudget: 80 });
      expect(JSON.stringify(view)).toBe(before);
      expect(intent).not.toBeNull();
      expect(legalByApplying(view, seat, intent!)).toBe(true);
    }
  });

  it("is deterministic for the same view, seed and budget", () => {
    for (const { view, seat } of views) {
      const a = pickAiActionDetailed(view, seat, { difficulty: "low", random: mulberry32(5), nodeBudget: 120 });
      const b = pickAiActionDetailed(view, seat, { difficulty: "low", random: mulberry32(5), nodeBudget: 120 });
      expect(b).toEqual(a);
    }
  });

  it("respects the node budget", () => {
    for (const { view, seat } of views) {
      const result = pickAiActionDetailed(view, seat, { difficulty: "low", random: mulberry32(2), nodeBudget: 25 });
      expect(result.nodes).toBeLessThanOrEqual(25);
      expect(result.intent).not.toBeNull();
    }
  });

  it("falls back to a legal intent with a zero budget", () => {
    const { view, seat } = views[0]!;
    const result = pickAiActionDetailed(view, seat, { difficulty: "low", random: mulberry32(2), nodeBudget: 0 });
    expect(result.fellBack).toBe(true);
    expect(legalByApplying(view, seat, result.intent!)).toBe(true);
  });

  it("returns null when the seat may not act or the game is over", () => {
    const { room } = newGame(2);
    const who = whoMayAct(room);
    expect(who.kind).not.toBe("none");
    const waiting = who.kind === "none" ? "p1" : who.player === "p1" ? "p2" : "p1";
    const view = redactRoomForViewer(room, { playerId: waiting, viewerRole: "player" });
    expect(pickAiAction(view, waiting, { difficulty: "low", random: mulberry32(1) })).toBeNull();
    const over = { ...room, gameOutcome: { winnerPlayerIds: ["p1"] } } as Room;
    expect(pickAiAction(over, "p1", { difficulty: "low", random: mulberry32(1) })).toBeNull();
  });

  it("an injected clock cap only shortens the search", () => {
    const { view, seat } = views[1]!;
    let t = 0;
    const result = pickAiActionDetailed(view, seat, {
      difficulty: "low",
      random: mulberry32(3),
      nodeBudget: 300,
      timeBudgetMs: 5,
      now: () => (t += 1),
    });
    expect(result.intent).not.toBeNull();
    expect(result.nodes).toBeLessThan(300);
  });
});
