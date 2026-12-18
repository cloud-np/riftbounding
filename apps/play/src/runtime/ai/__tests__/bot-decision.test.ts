import { describe, expect, it } from "vitest";

import { redactRoomForViewer } from "@rift/sync";

// The AI package's headless strict duel builder (fixture decks), reused for an on-device check.
import { newGame } from "../../../../../../packages/ai/test/harness";
import { decideBotAction, seedFromRequestId } from "../bot-decision";

describe("seedFromRequestId", () => {
  it("is stable and differs between requests", () => {
    expect(seedFromRequestId("bot:3:1")).toBe(seedFromRequestId("bot:3:1"));
    expect(seedFromRequestId("bot:3:1")).not.toBe(seedFromRequestId("bot:4:1"));
  });
});

describe("decideBotAction (on-device practice bot)", () => {
  it("returns a move for the seat that may act, from that seat's redacted view", () => {
    const { room } = newGame(7);
    const results = room.players.map((player) =>
      decideBotAction({
        requestId: `${player.id}:0:1`,
        botId: player.id,
        difficulty: "low",
        view: redactRoomForViewer(room, { playerId: player.id, viewerRole: "player" }),
      }),
    );
    const moves = results.filter((result) => result.intent !== null);
    expect(moves.length).toBeGreaterThan(0);
    for (const result of results) expect(result.ms).toBeLessThan(5000);
  });

  it("is deterministic for the same request", () => {
    const { room } = newGame(11);
    const actor = room.players.find(
      (player) =>
        decideBotAction({
          requestId: "probe",
          botId: player.id,
          difficulty: "low",
          view: redactRoomForViewer(room, { playerId: player.id, viewerRole: "player" }),
        }).intent !== null,
    )!;
    const job = {
      requestId: `${actor.id}:0:1`,
      botId: actor.id,
      difficulty: "low" as const,
      view: redactRoomForViewer(room, { playerId: actor.id, viewerRole: "player" }),
    };
    expect(decideBotAction(job).intent).toEqual(decideBotAction(job).intent);
  });

  it("never throws on a broken view and declines instead", () => {
    const result = decideBotAction({
      requestId: "x",
      botId: "nobody",
      difficulty: "low",
      view: {} as never,
    });
    expect(result.intent).toBeNull();
  });
});
