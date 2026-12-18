/**
 * Practice-bot difficulty: persisted on the bot seat, "random" is untouched, and the "low"
 * seat is decided on the host's device (`bot_decision_request` / `bot_decision`) with the server
 * as referee and a random-picker fallback.
 */
import { describe, expect, it, vi } from "vitest";
import type { Room, RulesIntent } from "@rift/protocol";
import { strictWhoMayAct } from "@rift/engine";

import { CoordinatorCore } from "../src/core/CoordinatorCore";
import { BOT_DECISION_TIMEOUT_MS, botRedactedView, nextBotIntent } from "../src/core/bot-driver";
import { MatchRoomCore } from "../src/core/MatchRoomCore";
import type { CoreTransport, Identity, MatchRoomSeed } from "../src/core/types";

type Sent = { connectionId: string; message: Record<string, unknown> };

class FakeTransport implements CoreTransport {
  sent: Sent[] = [];
  send(connectionId: string, message: Record<string, unknown>): void {
    this.sent.push({ connectionId, message });
  }
  close(): void {}
  messagesFor(connectionId: string, type?: string): Record<string, unknown>[] {
    return this.sent
      .filter((entry) => entry.connectionId === connectionId)
      .map((entry) => entry.message)
      .filter((message) => !type || message.type === type);
  }
}

const identities: Record<string, Identity> = {
  "alice-token": { sub: "alice", name: "Alice", expiresAt: null },
  "mallory-token": { sub: "mallory", name: "Mallory", expiresAt: null },
};

/** Deterministic clock whose time only moves when the test says so. */
function makeClock() {
  const state = { now: 1_000, rng: 0x1234_5678 };
  return {
    state,
    now: () => state.now,
    rng: () => {
      state.rng = (state.rng + 0x6d2b79f5) >>> 0;
      let t = state.rng;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
    },
  };
}

const DECK = `Legend:
1 Ahri, Nine-Tailed Fox
Champion:
1 Ahri, Nine-Tailed Fox
MainDeck:
4 Spirit Scout
4 Feral Instinct
4 Runeblade
4 Mystic Shot
Battlefields:
2 Training Grounds
1 Mountain Pass
Runes:
4 Fury Rune
4 Calm Rune
Sideboard:
1 Back to Back`;

/** Same shell as DECK but without Feral Instinct, so the bot's deck is observable. */
const BOT_DECK = DECK.replace("4 Feral Instinct\n", "4 Spirit Scout\n");

type Difficulty = "random" | "low" | "medium" | "high";

function botSeed(difficulty: Difficulty | undefined, botDeck = DECK): MatchRoomSeed {
  return {
    roomCode: "BOT123",
    createdAt: 1_000,
    roomMode: "single_player",
    gameVariant: "duel",
    playMode: "constructed",
    deckRulesMode: "unrestricted",
    matchFormat: "bo1",
    rulesMode: "strict",
    players: [
      {
        playerId: "alice",
        name: "Alice",
        seat: 0,
        authSubject: "alice",
        decklist: DECK,
        controlledPlayerIds: ["alice"],
      },
      {
        playerId: "bot",
        name: "Practice Bot",
        seat: 1,
        authSubject: null,
        decklist: botDeck,
        isSoloOpponent: true,
        isBot: true,
        ...(difficulty ? { botDifficulty: difficulty } : {}),
      },
    ],
  };
}

async function join(core: MatchRoomCore, connectionId: string, token: string): Promise<void> {
  core.addConnection(connectionId);
  await core.handleMessage(connectionId, {
    type: "join_shell",
    gameInstanceId: "BOT123",
    roomCode: "BOT123",
    authToken: token,
  });
}

async function startMatch(core: MatchRoomCore, connectionId = "conn-alice"): Promise<void> {
  await core.handleMessage(connectionId, {
    type: "room_shell_action",
    gameInstanceId: "BOT123",
    action: { type: "start_lobby_match" },
    clientActionId: "start-bot",
  });
  await core.handleMessage(connectionId, {
    type: "join_game",
    gameInstanceId: "BOT123",
    roomCode: "BOT123",
    authToken: "alice-token",
  });
}

async function setup(difficulty: Difficulty | undefined, botDeck = DECK) {
  const transport = new FakeTransport();
  const clock = makeClock();
  const core = await MatchRoomCore.create(botSeed(difficulty, botDeck), {
    transport,
    clock,
    verifyToken: async (token) => identities[token] ?? null,
  });
  await join(core, "conn-alice", "alice-token");
  await startMatch(core);
  return { core, transport, clock };
}

async function humanAction(core: MatchRoomCore, action: Record<string, unknown>, id: string) {
  await core.handleMessage("conn-alice", {
    type: "action_intent",
    gameInstanceId: "BOT123",
    action,
    actorPlayerId: "alice",
    clientActionId: id,
    clientBaseSequence: core.sequence,
  });
}

type Request = { botId: string; requestId: string; difficulty: string; view: Room; timeoutMs: number };

function requests(transport: FakeTransport, connectionId = "conn-alice"): Request[] {
  return transport.messagesFor(connectionId, "bot_decision_request") as unknown as Request[];
}

function reply(core: MatchRoomCore, request: Request, intent: RulesIntent | null, connectionId = "conn-alice") {
  return core.handleMessage(connectionId, {
    type: "bot_decision",
    gameInstanceId: "BOT123",
    botId: request.botId,
    requestId: request.requestId,
    intent,
  });
}

/** Human ends the turn so the bot may act on a "low" seat. */
async function reachBotRequest(difficulty: Difficulty = "low") {
  const ctx = await setup(difficulty);
  await humanAction(ctx.core, { type: "rules_end_turn" }, "end-turn");
  return ctx;
}

describe("room creation: difficulty and opponent deck", () => {
  async function create(extra: Record<string, unknown>) {
    const seeds: MatchRoomSeed[] = [];
    const coordinator = new CoordinatorCore({
      clock: { now: () => 1_000, rng: () => 0.5 },
      createMatchRoom: async (seed) => {
        seeds.push(structuredClone(seed));
        return { roomCode: "BOT999", phase: "lobby" };
      },
    });
    const response = await coordinator.createRoom(
      {
        action: "create_room",
        operationId: `operation:${Math.random().toString(36).slice(2)}`,
        playerName: "Alice",
        playMode: "constructed",
        matchFormat: "bo1",
        roomMode: "single_player",
        gameVariant: "duel",
        opponent: "bot",
        decklist: DECK,
        ...extra,
      },
      { sub: "alice", name: "Alice", expiresAt: null },
    );
    expect(response.status).toBe(200);
    return seeds[0]!;
  }

  it("defaults to random, accepts each difficulty and ignores unknown values", async () => {
    expect((await create({})).players[1]?.botDifficulty).toBe("random");
    for (const difficulty of ["random", "low", "medium", "high"] as const) {
      expect((await create({ botDifficulty: difficulty })).players[1]?.botDifficulty).toBe(difficulty);
    }
    expect((await create({ botDifficulty: "godlike" })).players[1]?.botDifficulty).toBe("random");
  });

  it("gives the bot its own opponent deck, else the host's", async () => {
    const own = await create({ opponentDecklist: BOT_DECK });
    expect(own.players[1]?.decklist).toBe(BOT_DECK);
    expect(own.players[0]?.decklist).toBe(DECK);
    expect((await create({})).players[1]?.decklist).toBe(DECK);
  });

  it("does not stamp a difficulty on human seats of non-bot solo rooms", async () => {
    const seed = await create({ opponent: undefined, roomMode: "solo_lab" });
    expect(seed.players.every((player) => player.botDifficulty === undefined)).toBe(true);
  });
});

describe("MatchRoomCore bot difficulty", () => {
  it("persists the difficulty on the bot player across start, serialization and rewind", async () => {
    const { core, transport, clock } = await setup("low");
    const diff = (room: Room) => room.players.find((player) => player.id === "bot")?.botDifficulty;
    expect(diff(core.room)).toBe("low");
    expect(core.sessionDoc.players.find((player) => player.id === "bot")?.botDifficulty).toBe("low");

    const restored = MatchRoomCore.fromSerialized(JSON.parse(JSON.stringify(core.toSerialized())), {
      transport: new FakeTransport(),
      clock,
      verifyToken: async () => null,
    });
    expect(diff(restored.room)).toBe("low");

    await humanAction(core, { type: "rules_end_turn" }, "end-turn");
    expect(requests(transport).length).toBe(1);
    expect(requests(transport)[0]?.difficulty).toBe("low");
    await humanAction(core, { type: "rewind_last_action" }, "rewind");
    expect(diff(core.room)).toBe("low");
  });

  it("plays the chosen decks for both seats", async () => {
    const { core } = await setup("random", BOT_DECK);
    const names = (playerId: string) => {
      const board = core.room.players.find((player) => player.id === playerId)?.board;
      return JSON.stringify(board);
    };
    expect(names("alice")).toContain("Feral Instinct");
    expect(names("bot")).not.toContain("Feral Instinct");
    expect(
      core.room.players.find((player) => player.id === "bot")?.decklistRaw ??
        core.sessionDoc.players.find((player) => player.id === "bot")?.decklistRaw,
    ).toBe(BOT_DECK);
  });

  it.each(["random", "medium", "high"] as const)(
    "%s keeps the server-driven picker and never asks the client",
    async (difficulty) => {
      const { core, transport } = await setup(difficulty);
      const patchesBefore = transport.messagesFor("conn-alice", "authoritative_patch_commit").length;
      await humanAction(core, { type: "rules_end_turn" }, "end-turn");
      expect(requests(transport)).toHaveLength(0);
      expect(core.pendingBotDecision).toBeNull();
      const botPatches = transport
        .messagesFor("conn-alice", "authoritative_patch_commit")
        .slice(patchesBefore)
        .filter((frame) => frame.clientActionId === undefined);
      expect(botPatches.length).toBeGreaterThan(0);
    },
  );

  it("low: asks the host with the bot's redacted view and waits", async () => {
    const { core, transport, clock } = await reachBotRequest();
    const [request] = requests(transport);
    expect(requests(transport)).toHaveLength(1);
    expect(request).toMatchObject({ botId: "bot", difficulty: "low", timeoutMs: BOT_DECISION_TIMEOUT_MS });
    expect(request?.requestId).toBe(`bot:${core.room.actionCount ?? 0}:${core.sequence}`);
    expect(core.pendingBotDecision?.deadline).toBe(clock.state.now + BOT_DECISION_TIMEOUT_MS);

    const botSeat = request!.view.players.find((player) => player.id === "bot")!;
    const humanSeat = request!.view.players.find((player) => player.id === "alice")!;
    expect(botSeat.board?.hand.every((card) => !card.id.startsWith("__hidden_zone__"))).toBe(true);
    expect(humanSeat.board?.hand.length).toBeGreaterThan(0);
    expect(humanSeat.board?.hand.every((card) => card.id.startsWith("__hidden_zone__"))).toBe(true);
    // The payload is exactly the bot's own projection.
    expect(request!.view).toEqual(JSON.parse(JSON.stringify(botRedactedView(core.room, "bot"))));
    // The bot has not acted on its own.
    expect(core.room.rules!.turn.player).toBe("bot");
  });

  it("low: applies a valid reply as the bot's action and asks again", async () => {
    const { core, transport } = await reachBotRequest();
    const first = requests(transport)[0]!;
    const intent = nextBotIntent(core.room, "bot", () => 0.5)!;
    const patchesBefore = transport.messagesFor("conn-alice", "authoritative_patch_commit").length;
    const countBefore = core.room.actionCount ?? 0;
    await reply(core, first, intent);

    expect(core.room.actionCount ?? 0).toBeGreaterThan(countBefore);
    const patches = transport
      .messagesFor("conn-alice", "authoritative_patch_commit")
      .slice(patchesBefore);
    expect(patches.length).toBe(1);
    expect((patches[0]!.action as { type: string }).type).toBe(intent.type);
    const all = requests(transport);
    if (core.room.rules!.turn.player === "bot" && !core.room.gameOutcome) {
      const who = strictWhoMayAct(core.room);
      if (who && who.kind !== "none" && who.player === "bot") {
        expect(all.length).toBe(2);
        expect(all[1]!.requestId).not.toBe(first.requestId);
      }
    }
    expect(transport.messagesFor("conn-alice", "error")).toHaveLength(0);
  });

  it("low: ignores stale, duplicate, foreign and wrong-bot replies", async () => {
    const { core, transport } = await reachBotRequest();
    await join(core, "conn-mallory", "mallory-token").catch(() => undefined);
    const first = requests(transport)[0]!;
    const intent = nextBotIntent(core.room, "bot", () => 0.5)!;
    const count = core.room.actionCount ?? 0;

    await reply(core, { ...first, requestId: "bot:0:0" }, intent); // stale id
    await reply(core, { ...first, botId: "alice" }, intent); // wrong bot
    await reply(core, first, intent, "conn-mallory"); // not the owner
    expect(core.room.actionCount ?? 0).toBe(count);
    expect(core.pendingBotDecision?.requestId).toBe(first.requestId);

    await reply(core, first, intent); // accepted
    const afterFirst = core.room.actionCount ?? 0;
    expect(afterFirst).toBeGreaterThan(count);
    await reply(core, first, intent); // duplicate of the answered request
    expect(core.room.actionCount ?? 0).toBe(afterFirst);
  });

  it("low: a rejected intent falls back to the random picker without a client error", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { core, transport } = await reachBotRequest();
    const first = requests(transport)[0]!;
    const count = core.room.actionCount ?? 0;
    await reply(core, first, { type: "rules_cast_not_a_thing" } as unknown as RulesIntent);
    expect(core.room.actionCount ?? 0).toBeGreaterThan(count);
    expect(transport.messagesFor("conn-alice", "error")).toHaveLength(0);
    expect(errors.mock.calls.some((call) => String(call[0]).includes("[bot-room BOT123] action bot"))).toBe(true);
    errors.mockRestore();
  });

  it("low: a null decision lets the server pick", async () => {
    const { core, transport } = await reachBotRequest();
    const count = core.room.actionCount ?? 0;
    await reply(core, requests(transport)[0]!, null);
    expect(core.room.actionCount ?? 0).toBeGreaterThan(count);
  });

  it("low: falls back to the random picker once the timeout elapses", async () => {
    const { core, transport, clock } = await reachBotRequest();
    const count = core.room.actionCount ?? 0;
    clock.state.now += BOT_DECISION_TIMEOUT_MS - 1;
    await core.checkBotDecisionTimeout();
    expect(core.room.actionCount ?? 0).toBe(count);
    expect(core.nextBotAlarmAt()).not.toBeNull();
    clock.state.now += 1;
    await core.checkBotDecisionTimeout();
    expect(core.room.actionCount ?? 0).toBeGreaterThan(count);
    expect(transport.messagesFor("conn-alice", "error")).toHaveLength(0);
  });

  it("low: a late reply after the fallback is ignored", async () => {
    const { core, transport, clock } = await reachBotRequest();
    const first = requests(transport)[0]!;
    const intent = nextBotIntent(core.room, "bot", () => 0.5)!;
    clock.state.now += BOT_DECISION_TIMEOUT_MS;
    await core.checkBotDecisionTimeout();
    const count = core.room.actionCount ?? 0;
    await reply(core, first, intent);
    expect(core.room.actionCount ?? 0).toBe(count);
  });

  it("low: picks immediately when the host is disconnected, and when it disconnects mid-request", async () => {
    const { core, transport } = await reachBotRequest();
    const count = core.room.actionCount ?? 0;
    await core.removeConnection("conn-alice");
    expect(core.pendingBotDecision).toBeNull();
    expect(core.room.actionCount ?? 0).toBeGreaterThan(count);
    expect(transport.messagesFor("conn-alice", "error")).toHaveLength(0);
  });

  it("low: the request is re-sent to a reconnecting host and survives serialization", async () => {
    const { core, transport, clock } = await reachBotRequest();
    const first = requests(transport)[0]!;
    const restored = MatchRoomCore.fromSerialized(JSON.parse(JSON.stringify(core.toSerialized())), {
      transport,
      clock,
      verifyToken: async (token) => identities[token] ?? null,
    });
    expect(restored.pendingBotDecision?.requestId).toBe(first.requestId);
    expect(restored.nextBotAlarmAt()).toBe(core.pendingBotDecision?.deadline);
    await join(restored, "conn-new", "alice-token");
    await restored.handleMessage("conn-new", {
      type: "resume_game",
      gameInstanceId: "BOT123",
      roomCode: "BOT123",
      authToken: "alice-token",
      clientSequence: 0,
    });
    expect(requests(transport, "conn-new").at(-1)?.requestId).toBe(first.requestId);
  });

  it("low: a human rewind holds the bot and drops the pending request", async () => {
    const { core, transport } = await reachBotRequest();
    expect(core.pendingBotDecision).not.toBeNull();
    await humanAction(core, { type: "rewind_last_action" }, "rewind");
    expect(core.room.botPause).toBe(true);
    expect(core.pendingBotDecision).toBeNull();
    expect(requests(transport)).toHaveLength(1);
  });
});
