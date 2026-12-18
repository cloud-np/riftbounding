import { describe, expect, it } from "vitest";

import { HAND_LIFT_TO_PLAY_PX, handPlayLineY, isLiftedToPlay } from "../hand-lift";

describe("handPlayLineY", () => {
  it("is a short throw above the grab point, wherever the card was grabbed", () => {
    expect(handPlayLineY(800, 700)).toBe(700 - HAND_LIFT_TO_PLAY_PX);
    expect(handPlayLineY(800, 880)).toBe(880 - HAND_LIFT_TO_PLAY_PX);
    expect(handPlayLineY(null, 850, 30)).toBe(820);
  });
  it("is a small distance (a couple of card-widths of a pixel nudge, not half the screen)", () => {
    expect(HAND_LIFT_TO_PLAY_PX).toBeGreaterThanOrEqual(16);
    expect(HAND_LIFT_TO_PLAY_PX).toBeLessThanOrEqual(40);
  });
});

describe("isLiftedToPlay", () => {
  const line = handPlayLineY(800, 700);
  it("is false for small wiggles", () => {
    expect(isLiftedToPlay(700, line)).toBe(false);
    expect(isLiftedToPlay(line + 1, line)).toBe(false);
  });
  it("is true after a short lift", () => {
    expect(isLiftedToPlay(line - 1, line)).toBe(true);
  });
  it("ignores unknown coordinates and missing lines", () => {
    expect(isLiftedToPlay(0, line)).toBe(false);
    expect(isLiftedToPlay(Number.NaN, line)).toBe(false);
    expect(isLiftedToPlay(200, null)).toBe(false);
  });
});
