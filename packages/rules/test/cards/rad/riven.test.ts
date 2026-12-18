/**
 * Riven cards — RAD-149 "Riven, The Exile" (entry replacement) and RAD-114 "Riven, Deserter"
 * (becomes-exhausted trigger + exhaust-a-unit activated ability).
 */
import { describe, expect, it } from "vitest";
import { effectiveMight, legalIntents, listActivatedAbilities } from "../../../src";
import { boardOf, fund, place } from "../../rules/effects/helpers";
import { resolveAll, withCards } from "../helpers";

function unit(s: ReturnType<typeof withCards>, player: string, name: string, zone: string, might: number, exhausted = false) {
  const card = place(s, player, name, zone, { exhausted });
  s.room.rules!.objects[card.id] = { ...(s.room.rules!.objects[card.id] ?? {}), baseMight: might };
  return card;
}

function activate(
  s: ReturnType<typeof withCards>,
  player: string,
  id: string,
  extra: Record<string, unknown> = {},
): void {
  const name = s.host.findCard(s.room, id)!.card.name;
  const ref = listActivatedAbilities(name)[0]!.ref;
  s.as(player)
    .apply({ type: "rules_activate", objectId: id, ability: ref, ...extra } as never)
    .expectOk();
}

function answerPrompt(s: ReturnType<typeof withCards>, ids: string[] | "yes"): void {
  const prompt = s.room.rules!.prompt!;
  s.as(prompt.playerId)
    .choose({ optionIds: ids === "yes" ? ["yes"] : ids })
    .expectOk();
}

/** Answer order prompts (all pending triggers) and pass until no further prompt opens. */
function settlePrompts(s: ReturnType<typeof withCards>, guard = 20): void {
  for (let index = 0; index < guard; index += 1) {
    const prompt = s.room.rules!.prompt;
    if (!prompt) {
      resolveAll(s);
      if (!s.room.rules!.prompt) return;
      continue;
    }
    if (prompt.kind === "order") answerPrompt(s, (prompt.options ?? []).map((option) => option.id));
    else answerPrompt(s, "yes");
  }
}

describe("Riven, The Exile [C:Riven, The Exile]", () => {
  it("[R190.2][R369.3] a Unit played to a battlefield I control enters ready even with no friendly Unit there", () => {
    const s = withCards(["Caitlyn, Patrolling"]);
    s.room.rules!.objects.battlefieldA = { controller: "p1" };
    fund(s, "p1", "Caitlyn, Patrolling");
    s.as("p1").play("Caitlyn, Patrolling", { location: "battlefieldA" }).expectOk();
    expect(s.findBoardCard("Caitlyn, Patrolling")!.exhausted).toBe(false);
  });

  it("[R190.2] stored control wins: an enemy Unit at my battlefield does not stop the ready entry", () => {
    const s = withCards(["Caitlyn, Patrolling"], ["Treasure Hunter"]);
    s.room.rules!.objects.battlefieldA = { controller: "p1" };
    place(s, "p2", "Treasure Hunter", "battlefieldA");
    fund(s, "p1", "Caitlyn, Patrolling");
    s.as("p1").play("Caitlyn, Patrolling", { location: "battlefieldA" }).expectOk();
    expect(s.findBoardCard("Caitlyn, Patrolling")!.exhausted).toBe(false);
  });

  it("[R190.2][R822.1.b] an Ambush Unit played to a battlefield I do not control still enters exhausted", () => {
    const s = withCards(["Diana, No Longer human"]);
    place(s, "p1", "Caitlyn, Patrolling", "battlefieldA");
    s.room.rules!.objects.battlefieldA = { controller: "p2" };
    fund(s, "p1", "Diana, No Longer human");
    s.as("p1").play("Diana, No Longer human", { location: "battlefieldA" }).expectOk();
    expect(s.findBoardCard("Diana, No Longer human")!.exhausted).toBe(true);
  });

  it("[R369.3] a Unit played to my base still enters exhausted", () => {
    const s = withCards(["Caitlyn, Patrolling"]);
    s.room.rules!.objects.battlefieldA = { controller: "p1" };
    fund(s, "p1", "Caitlyn, Patrolling");
    s.as("p1").play("Caitlyn, Patrolling").expectOk();
    expect(s.findBoardCard("Caitlyn, Patrolling")!.exhausted).toBe(true);
  });

  it("[R369.3] another player's copy of the legend does not ready my Units", () => {
    const s = withCards(["Caitlyn, Patrolling"], ["Riven, The Exile"]);
    s.room.rules!.objects.battlefieldA = { controller: "p1" };
    // Only p2's legend is Riven; p1's fixture legend is removed.
    boardOf(s, "p1").legend.splice(0, 1);
    place(s, "p2", "Riven, The Exile", "legend");
    fund(s, "p1", "Caitlyn, Patrolling");
    s.as("p1").play("Caitlyn, Patrolling", { location: "battlefieldA" }).expectOk();
    expect(s.findBoardCard("Caitlyn, Patrolling")!.exhausted).toBe(true);
  });
});

describe("Riven, Deserter [C:Riven, Deserter]", () => {
  it("[R415][R383.2.a] +1 when another friendly Unit becomes exhausted by moving", () => {
    const s = withCards(["Riven, Deserter", "Caitlyn, Patrolling"]);
    const riven = unit(s, "p1", "Riven, Deserter", "base", 5);
    unit(s, "p1", "Caitlyn, Patrolling", "base", 3);
    s.as("p1").move("Caitlyn, Patrolling", "battlefieldA").expectOk();
    resolveAll(s);
    expect(effectiveMight(s.room, riven.id, s.host)).toBe(6);
  });

  it("[R415] each simultaneous exhaustion triggers separately (self-exhaust excluded)", () => {
    const s = withCards(["Riven, Deserter", "Caitlyn, Patrolling", "Astral Heron", "Unchecked Power"]);
    const riven = unit(s, "p1", "Riven, Deserter", "base", 5);
    unit(s, "p1", "Caitlyn, Patrolling", "base", 3);
    unit(s, "p1", "Astral Heron", "base", 7);
    fund(s, "p1", "Unchecked Power");
    s.as("p1").play("Unchecked Power").expectOk();
    settlePrompts(s);
    // Caitlyn and Astral Heron each give +1; Riven exhausting itself gives nothing.
    expect(effectiveMight(s.room, riven.id, s.host)).toBe(7);
  });

  it("[R383.2.c.3.b] an effect still triggers it when the exhausted Unit dies in the same resolution", () => {
    const s = withCards(["Riven, Deserter", "Caitlyn, Patrolling", "Unchecked Power"]);
    const riven = unit(s, "p1", "Riven, Deserter", "base", 5);
    const victim = unit(s, "p1", "Caitlyn, Patrolling", "battlefieldA", 3);
    fund(s, "p1", "Unchecked Power");
    s.as("p1").play("Unchecked Power").expectOk();
    resolveAll(s);
    expect(s.host.findCard(s.room, victim.id)?.zone).toBe("trash");
    expect(effectiveMight(s.room, riven.id, s.host)).toBe(6);
  });

  it("[R415] moving this card does not trigger its own ability", () => {
    const s = withCards(["Riven, Deserter"]);
    const riven = unit(s, "p1", "Riven, Deserter", "base", 5);
    s.as("p1").move("Riven, Deserter", "battlefieldA").expectOk();
    resolveAll(s);
    expect(effectiveMight(s.room, riven.id, s.host)).toBe(5);
  });

  it("[R143.4] a Unit entering exhausted does not 'become exhausted'", () => {
    const s = withCards(["Riven, Deserter", "Caitlyn, Patrolling"]);
    const riven = unit(s, "p1", "Riven, Deserter", "base", 5);
    fund(s, "p1", "Caitlyn, Patrolling");
    s.as("p1").play("Caitlyn, Patrolling").expectOk();
    resolveAll(s);
    expect(s.findBoardCard("Caitlyn, Patrolling")!.exhausted).toBe(true);
    expect(effectiveMight(s.room, riven.id, s.host)).toBe(5);
  });

  it("[R412.4] an enemy Unit becoming exhausted does not trigger it", () => {
    const s = withCards(["Riven, Deserter"], ["Caitlyn, Patrolling"], { firstPlayer: "p2" });
    const riven = unit(s, "p1", "Riven, Deserter", "base", 5);
    unit(s, "p2", "Caitlyn, Patrolling", "base", 3);
    s.as("p2").move("Caitlyn, Patrolling", "battlefieldA").expectOk();
    resolveAll(s);
    expect(effectiveMight(s.room, riven.id, s.host)).toBe(5);
  });

  it("[R377.1][R415.4] exhausting another Unit as the cost readies the target and gives +1", () => {
    const s = withCards(["Riven, Deserter", "Caitlyn, Patrolling", "Astral Heron"]);
    const riven = unit(s, "p1", "Riven, Deserter", "base", 5);
    const cost = unit(s, "p1", "Caitlyn, Patrolling", "base", 3);
    const target = unit(s, "p1", "Astral Heron", "base", 7, true);
    activate(s, "p1", riven.id, {
      choices: { "target:0": target.id },
      plan: { exhaust: [cost.id] },
    });
    resolveAll(s);
    expect(s.host.isExhausted(s.room, cost.id)).toBe(true);
    expect(s.host.isExhausted(s.room, target.id)).toBe(false);
    expect(effectiveMight(s.room, riven.id, s.host)).toBe(6);
  });

  it("[R377.1] this card may pay its own cost; exhausting itself gives no +1", () => {
    const s = withCards(["Riven, Deserter", "Caitlyn, Patrolling"]);
    const riven = unit(s, "p1", "Riven, Deserter", "base", 5);
    const target = unit(s, "p1", "Caitlyn, Patrolling", "base", 3, true);
    activate(s, "p1", riven.id, {
      choices: { "target:0": target.id },
      plan: { exhaust: [riven.id] },
    });
    resolveAll(s);
    expect(s.host.isExhausted(s.room, riven.id)).toBe(true);
    expect(s.host.isExhausted(s.room, target.id)).toBe(false);
    expect(effectiveMight(s.room, riven.id, s.host)).toBe(5);
  });

  it("[R377.1] the ready target may be any Unit, including an enemy Unit", () => {
    const s = withCards(["Riven, Deserter", "Caitlyn, Patrolling"], ["Astral Heron"]);
    const riven = unit(s, "p1", "Riven, Deserter", "base", 5);
    const cost = unit(s, "p1", "Caitlyn, Patrolling", "base", 3);
    const enemy = unit(s, "p2", "Astral Heron", "battlefieldB", 7, true);
    activate(s, "p1", riven.id, {
      choices: { "target:0": enemy.id },
      plan: { exhaust: [cost.id] },
    });
    resolveAll(s);
    expect(s.host.isExhausted(s.room, enemy.id)).toBe(false);
  });

  it("[R376][R386] the activated ability is once per turn and appears in the legal activations", () => {
    const s = withCards(["Riven, Deserter", "Caitlyn, Patrolling", "Astral Heron"]);
    const riven = unit(s, "p1", "Riven, Deserter", "base", 5);
    const cost = unit(s, "p1", "Caitlyn, Patrolling", "base", 3);
    const target = unit(s, "p1", "Astral Heron", "base", 7, true);
    const ref = listActivatedAbilities("Riven, Deserter")[0]!.ref;
    expect(legalIntents(s.room, "p1", s.host).activatable).toContainEqual({
      objectId: riven.id,
      ability: ref,
    });
    activate(s, "p1", riven.id, {
      choices: { "target:0": target.id },
      plan: { exhaust: [cost.id] },
    });
    resolveAll(s);
    expect(legalIntents(s.room, "p1", s.host).activatable).not.toContainEqual({
      objectId: riven.id,
      ability: ref,
    });
    // A second activation this turn is rejected by the Limit.
    s.as("p1").apply({
      type: "rules_activate",
      objectId: riven.id,
      ability: ref,
      choices: { "target:0": target.id },
      plan: { exhaust: [riven.id] },
    } as never);
    expect(s.lastError()).not.toBeNull();
  });

  it("[R411.2] with several ready Units the exhaust cost is prompted", () => {
    const s = withCards(["Riven, Deserter", "Caitlyn, Patrolling", "Astral Heron"]);
    const riven = unit(s, "p1", "Riven, Deserter", "base", 5);
    const cost = unit(s, "p1", "Caitlyn, Patrolling", "base", 3);
    unit(s, "p1", "Astral Heron", "base", 7);
    const target = unit(s, "p1", "Astral Heron", "base", 7, true);
    const ref = listActivatedAbilities("Riven, Deserter")[0]!.ref;
    s.as("p1")
      .apply({
        type: "rules_activate",
        objectId: riven.id,
        ability: ref,
        choices: { "target:0": target.id },
      } as never)
      .expectOk();
    const prompt = s.room.rules!.prompt!;
    expect(prompt.kind).toBe("choose-cost");
    expect(prompt.options!.map((option) => option.id)).toEqual(expect.arrayContaining([cost.id, riven.id]));
    answerPrompt(s, [cost.id]);
    resolveAll(s);
    expect(s.host.isExhausted(s.room, cost.id)).toBe(true);
    expect(s.host.isExhausted(s.room, target.id)).toBe(false);
  });

  it("[R355.7][R411.2] with several legal targets the ready target is prompted", () => {
    const s = withCards(["Riven, Deserter", "Caitlyn, Patrolling", "Astral Heron"]);
    const riven = unit(s, "p1", "Riven, Deserter", "base", 5);
    const cost = unit(s, "p1", "Caitlyn, Patrolling", "base", 3);
    const target = unit(s, "p1", "Astral Heron", "base", 7, true);
    const ref = listActivatedAbilities("Riven, Deserter")[0]!.ref;
    s.as("p1")
      .apply({
        type: "rules_activate",
        objectId: riven.id,
        ability: ref,
        plan: { exhaust: [cost.id] },
      } as never)
      .expectOk();
    const prompt = s.room.rules!.prompt!;
    expect(prompt.kind).toBe("choose-target");
    expect(prompt.options!.map((option) => option.id)).toEqual(expect.arrayContaining([target.id]));
    answerPrompt(s, [target.id]);
    resolveAll(s);
    expect(s.host.isExhausted(s.room, target.id)).toBe(false);
  });
});
