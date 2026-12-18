/**
 * Self-play benchmark: "low" vs "random" (seats swapped), plus random-vs-random baseline.
 *
 *   pnpm --filter @rift/ai bench
 *
 * Env: BENCH_GAMES (default 40), BENCH_SEED_START (1), BENCH_MAX_TURNS (60), BENCH_BASELINE
 * (games of random-vs-random, default = BENCH_GAMES), BENCH_NODES (node budget, default 300),
 * BENCH_DECK (fixture | catalog).
 */
import { it } from "vitest";
import { selfplay, type SelfplayReport } from "./harness";
import { aiPicker } from "./pickers";

function env(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return process.env[name] && Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
}

function tally(reports: SelfplayReport[]) {
  const out = { win: 0, turn_cap: 0, action_cap: 0, stuck: 0, crash: 0 };
  for (const report of reports) out[report.outcome] += 1;
  return out;
}

it("low vs random benchmark", () => {
  const games = env("BENCH_GAMES", 40);
  const start = env("BENCH_SEED_START", 1);
  const maxTurns = env("BENCH_MAX_TURNS", 60);
  const baseline = env("BENCH_BASELINE", games);
  const nodes = env("BENCH_NODES", 300);
  const deckMode = process.env.BENCH_DECK === "catalog" ? "catalog" : "fixture";
  const low = aiPicker("low", nodes);
  const random = aiPicker("random");

  const times: number[] = [];
  const nodeCounts: number[] = [];
  let lowWins = 0;
  let randomWins = 0;
  let undecided = 0;
  const reports: SelfplayReport[] = [];
  const failures: string[] = [];
  for (let index = 0; index < games; index += 1) {
    const seed = start + index;
    // Decks alternate by seed parity and first player by seed % 3: vary the low seat independently.
    const lowSeat = Math.floor(index / 2) % 2 === 0 ? "p1" : "p2";
    const report = selfplay(seed, {
      maxTurns,
      deckMode,
      defaultPicker: random,
      pickers: { [lowSeat]: low },
      onPick: ({ seat, ms, nodes: n }) => {
        if (seat === lowSeat) {
          times.push(ms);
          nodeCounts.push(n);
        }
      },
    });
    reports.push(report);
    let line = `seed ${seed} low=${lowSeat} ${report.outcome} turn ${report.turn} scores ${JSON.stringify(report.scores)}`;
    if (report.outcome === "win") {
      if (report.winnerPlayerIds?.includes(lowSeat)) lowWins += 1;
      else randomWins += 1;
    } else {
      undecided += 1;
      if (report.outcome === "stuck" || report.outcome === "crash") failures.push(`${seed}: ${report.reason}`);
    }
    console.log(line);
  }
  const base: SelfplayReport[] = [];
  for (let index = 0; index < baseline; index += 1) {
    base.push(selfplay(start + index, { maxTurns, deckMode, defaultPicker: random }));
  }

  times.sort((a, b) => a - b);
  nodeCounts.sort((a, b) => a - b);
  const decided = lowWins + randomWins;
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  console.log("");
  console.log(`low vs random: ${lowWins}W / ${randomWins}L of ${decided} decided (${undecided} undecided of ${games})`);
  console.log(`low win rate (decided): ${decided ? ((lowWins / decided) * 100).toFixed(1) : "n/a"}%`);
  console.log(`low-vs-random outcomes: ${JSON.stringify(tally(reports))}`);
  console.log(`random-vs-random outcomes (${baseline}): ${JSON.stringify(tally(base))}`);
  console.log(
    `low decision ms: n=${times.length} mean ${mean(times).toFixed(2)} p95 ${percentile(times, 0.95).toFixed(2)} max ${(times.at(-1) ?? 0).toFixed(2)}`,
  );
  console.log(
    `low nodes: mean ${mean(nodeCounts).toFixed(1)} p95 ${percentile(nodeCounts, 0.95)} max ${nodeCounts.at(-1) ?? 0}`,
  );
  if (failures.length) console.log(`failures:\n${failures.join("\n")}`);
}, 3_600_000);
