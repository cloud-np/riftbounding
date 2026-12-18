import { describe, expect, it } from "vitest";

import { chainStackPose } from "../ChainStackOverlay";

describe("chainStackPose", () => {
  it("keeps the top entry in place at full size", () => {
    expect(chainStackPose(0)).toEqual({ y: -0, x: -0, scale: 1, dim: 1 });
  });
  it("cascades older entries up-left, smaller and dimmer so they peek out", () => {
    const one = chainStackPose(1);
    const two = chainStackPose(2);
    expect(one.y).toBeLessThan(0);
    expect(two.y).toBeLessThan(one.y);
    expect(one.scale).toBeLessThan(1);
    expect(two.dim).toBeLessThan(one.dim);
    // a ~370px tall card scaled to 0.9 from its bottom loses ~37px; the lift must exceed that
    expect(-one.y).toBeGreaterThan(370 * (1 - one.scale) + 20);
  });
});
