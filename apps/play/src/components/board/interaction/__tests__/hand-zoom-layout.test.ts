import { describe, expect, it } from "vitest";

import { computeHandZoomLayout } from "../HandZoomLayer";

const vp = { width: 1600, height: 900 };

describe("computeHandZoomLayout", () => {
  it("keeps the lifted card at its slot, only moderately scaled", () => {
    const l = computeHandZoomLayout({ left: 700, top: 760, width: 130, height: 181 }, vp, 1.35);
    expect(l.width).toBeCloseTo(130 * 1.35);
    expect(l.left + l.width / 2).toBeCloseTo(765);
  });
  it("puts the rules panel on the roomier side, inside the viewport", () => {
    const left = computeHandZoomLayout({ left: 0, top: 760, width: 130, height: 181 }, vp, 1.35);
    const right = computeHandZoomLayout({ left: 1470, top: 760, width: 130, height: 181 }, vp, 1.35);
    expect(left.rulesSide).toBe("right");
    expect(right.rulesSide).toBe("left");
    expect(right.rulesLeft).toBeGreaterThanOrEqual(0);
    expect(left.rulesLeft + left.rulesW).toBeLessThanOrEqual(vp.width);
  });
});
