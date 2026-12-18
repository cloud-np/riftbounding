import { describe, expect, it } from "vitest";
import type { Room } from "@rift/protocol";
import { WEIGHTS, evaluateRoom } from "../src";
import { newGame } from "./harness";

function clone(room: Room): Room {
  return structuredClone(room);
}

describe("evaluateRoom", () => {
  const { room, host } = newGame(3);
  const bot = room.rules!.turn.player;
  const other = host.playerIds(room).find((id) => id !== bot)!;
  const zones = host.battlefieldZones(room);

  it("is zero-sum-ish: more points is better for the owner and worse for the opponent", () => {
    const ahead = clone(room);
    ahead.players.find((p) => p.id === bot)!.board!.score = 3;
    expect(evaluateRoom(ahead, bot, host)).toBeGreaterThan(evaluateRoom(room, bot, host) + 2 * WEIGHTS.POINT);
    expect(evaluateRoom(ahead, other, host)).toBeLessThan(evaluateRoom(room, other, host));
  });

  it("values controlling a battlefield over leaving it uncontrolled or lost", () => {
    const zone = zones[0]!;
    const controlled = clone(room);
    controlled.rules!.objects[zone] = { ...(controlled.rules!.objects[zone] ?? {}), controller: bot };
    const lost = clone(room);
    lost.rules!.objects[zone] = { ...(lost.rules!.objects[zone] ?? {}), controller: other };
    const none = evaluateRoom(room, bot, host);
    expect(evaluateRoom(controlled, bot, host)).toBeGreaterThan(none);
    expect(evaluateRoom(lost, bot, host)).toBeLessThan(none);
  });

  it("values an unscored hold above an already scored one", () => {
    const zone = zones[0]!;
    const pending = clone(room);
    pending.rules!.objects[zone] = { ...(pending.rules!.objects[zone] ?? {}), controller: bot };
    pending.rules!.scoredThisTurn[bot] = [];
    const scored = clone(pending);
    scored.rules!.scoredThisTurn[bot] = [zone];
    expect(evaluateRoom(pending, bot, host)).toBeGreaterThan(evaluateRoom(scored, bot, host));
  });

  it("makes win/loss dominate everything else", () => {
    const won = clone(room);
    won.gameOutcome = { winnerPlayerIds: [bot] } as Room["gameOutcome"];
    const lost = clone(room);
    lost.gameOutcome = { winnerPlayerIds: [other] } as Room["gameOutcome"];
    const richLoss = clone(lost);
    richLoss.players.find((p) => p.id === bot)!.board!.score = 7;
    expect(evaluateRoom(won, bot, host)).toBe(WEIGHTS.TERMINAL);
    expect(evaluateRoom(lost, bot, host)).toBe(-WEIGHTS.TERMINAL);
    expect(evaluateRoom(richLoss, bot, host)).toBeLessThan(evaluateRoom(room, bot, host));
    const nearWin = clone(room);
    nearWin.players.find((p) => p.id === bot)!.board!.score = 7;
    expect(evaluateRoom(won, bot, host)).toBeGreaterThan(evaluateRoom(nearWin, bot, host));
  });

  it("does not mutate its input", () => {
    const before = JSON.stringify(room);
    evaluateRoom(room, bot, host);
    expect(JSON.stringify(room)).toBe(before);
  });
});
