import { describe, expect, it } from "vitest";
import { selfplay } from "./harness";
import { aiPicker } from "./pickers";

describe("low-vs-random smoke", () => {
  it("plays seeded games with no crash or stuck (both seat orders)", () => {
    const low = aiPicker("low", 60);
    const random = aiPicker("random");
    for (const [seed, seat] of [[1, "p1"], [2, "p2"], [3, "p2"]] as const) {
      const report = selfplay(seed, { maxTurns: 12, defaultPicker: random, pickers: { [seat]: low } });
      expect(["crash", "stuck"], `seed ${seed}: ${report.outcome} ${report.reason ?? ""}`).not.toContain(report.outcome);
    }
  });
});
