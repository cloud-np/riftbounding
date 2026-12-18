import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Room } from "@rift/protocol";

import { buildArrowGeometry, quadTangent } from "../arrow-geometry";
import {
  ARROW_PALETTE,
  ArrowGlyph,
  TargetArrowOverlay,
  anchorForId,
  anchorSelectorsFor,
  collectTrackedArrows,
  fallbackAimPoint,
  paletteFromSolid,
  pickAnchorCenter,
} from "../TargetArrowOverlay";

const curve = { startX: 100, startY: 500, endX: 700, endY: 200, ctrlX: 340, ctrlY: 280 };

describe("tapered arrow geometry", () => {
  const g = buildArrowGeometry(
    { x: curve.startX, y: curve.startY },
    { x: curve.ctrlX, y: curve.ctrlY },
    { x: curve.endX, y: curve.endY },
  );

  it("is thin at the source and ~10-14px at the head end", () => {
    expect(g.widthStart).toBeLessThan(4);
    expect(g.widthEnd).toBeGreaterThanOrEqual(10);
    expect(g.widthEnd).toBeLessThanOrEqual(14);
    expect(g.body.startsWith("M ")).toBe(true);
    expect(g.body.endsWith("Z")).toBe(true);
  });

  it("puts the spearhead tip on the target, oriented on the curve tangent", () => {
    expect(g.tip).toEqual({ x: 700, y: 200 });
    expect(g.head.startsWith("M 700.00 200.00")).toBe(true);
    const t = quadTangent({ x: 100, y: 500 }, { x: 340, y: 280 }, { x: 700, y: 200 }, 1);
    expect(g.dir.x).toBeCloseTo(t.x, 5);
    expect(g.dir.y).toBeCloseTo(t.y, 5);
    expect(g.angleDeg).toBeCloseTo((Math.atan2(t.y, t.x) * 180) / Math.PI, 5);
    expect(g.headHalfWidth).toBeGreaterThan(g.widthEnd / 2);
  });

  it("shrinks the glyph for very short arrows and never yields NaN", () => {
    const tiny = buildArrowGeometry({ x: 10, y: 10 }, { x: 10, y: 9 }, { x: 10, y: 10 });
    expect(tiny.body).not.toContain("NaN");
    expect(tiny.head).not.toContain("NaN");
    const short = buildArrowGeometry({ x: 0, y: 0 }, { x: 20, y: -10 }, { x: 40, y: 0 });
    expect(short.headLength).toBeLessThan(g.headLength);
  });
});

describe("ArrowGlyph", () => {
  it("renders outline, gradient, flowing energy and a lock-on ring for a valid snap", () => {
    const html = renderToStaticMarkup(<ArrowGlyph uid="t" curve={curve} palette={ARROW_PALETTE.valid} lock="valid" />);
    expect(html).toContain('data-arrow-body="true"');
    expect(html).toContain('data-arrow-head="true"');
    expect(html).toContain("rb-arrow-flow");
    expect(html).toContain('data-arrow-lockon="true"');
    expect(html).toContain("url(#t-grad)");
    expect(html).not.toContain("data-arrow-invalid-x");
  });

  it("shows the shaking X (and no lock ring) for an invalid target; passive arrows have neither", () => {
    const invalid = renderToStaticMarkup(<ArrowGlyph uid="t" curve={curve} palette={ARROW_PALETTE.invalid} lock="invalid" />);
    expect(invalid).toContain('data-arrow-invalid-x="true"');
    expect(invalid).toContain("rb-arrow-shake");
    expect(invalid).not.toContain("data-arrow-lockon");
    const passive = renderToStaticMarkup(<ArrowGlyph uid="t" curve={curve} palette={paletteFromSolid("#69c8e6")} lock="none" />);
    expect(passive).not.toContain("data-arrow-lockon");
    expect(passive).not.toContain("data-arrow-invalid-x");
    expect(passive).toContain("#69c8e6");
  });
});

function fakeElement(
  rect: { left: number; top: number; width: number; height: number },
  options: { inBoard?: boolean; ariaHidden?: boolean } = {},
): HTMLElement {
  const element = {
    getBoundingClientRect: () => rect,
    closest: (selector: string) => {
      if (selector === ".gb-board" && options.inBoard) return element;
      if (selector === '[aria-hidden="true"]' && options.ariaHidden) return element;
      return null;
    },
  };
  return element as unknown as HTMLElement;
}

function stubAnchors(map: Record<string, HTMLElement[]>): void {
  vi.stubGlobal("document", {
    querySelectorAll: (selector: string) => map[selector] ?? [],
  });
  vi.stubGlobal("window", { innerWidth: 1200, innerHeight: 800 });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("duplicate-safe anchor lookup", () => {
  it("skips zero-size/portal copies and uses the visible board copy", () => {
    const zero = fakeElement({ left: 0, top: 0, width: 0, height: 0 }, { inBoard: true });
    const portal = fakeElement({ left: 0, top: 0, width: 50, height: 70 }, { ariaHidden: true });
    const board = fakeElement({ left: 100, top: 200, width: 80, height: 110 }, { inBoard: true });
    stubAnchors({
      '[data-card-id="base_card"]': [zero, board],
      '[data-card-id="battlefield_card"]': [portal, board],
    });

    expect(anchorForId("base_card", "board")).toEqual({ x: 140, y: 255 });
    // A portal/hidden copy must not win over the live battlefield card.
    expect(anchorForId("battlefield_card", "board")).toEqual({ x: 140, y: 255 });
  });

  it("resolves attached gear and chain entries through their own anchors", () => {
    const gear = fakeElement({ left: 300, top: 120, width: 60, height: 84 }, { inBoard: true });
    const chain = fakeElement({ left: 820, top: 240, width: 100, height: 140 }, { inBoard: true });
    stubAnchors({
      '[data-attached-card-id="gear_1"]': [gear],
      '[data-chain-entry-id="chain_1"]': [chain],
    });

    expect(anchorForId("gear_1", "board")).toEqual({ x: 330, y: 162 });
    expect(anchorForId("chain_1", "chain")).toEqual({ x: 870, y: 310 });
    expect(anchorSelectorsFor("gear_1", "board")).toContain(
      '[data-attached-card-id="gear_1"]',
    );
    expect(anchorSelectorsFor("chain_1", "chain")[0]).toBe(
      '[data-chain-entry-id="chain_1"]',
    );
  });

  it("returns null only when every candidate is unmeasured", () => {
    expect(pickAnchorCenter([])).toBeNull();
    expect(
      pickAnchorCenter([
        { rect: { left: 0, top: 0, width: 0, height: 0 }, inBoard: true },
        { rect: { left: 0, top: 0, width: Number.NaN, height: 20 } },
      ]),
    ).toBeNull();
  });
});

describe("deterministic aim fallback", () => {
  it("shows an arrow immediately without a new pointer event", () => {
    const source = { x: 40, y: 90 };
    const firstCandidate = { x: 340, y: 260 };
    expect(fallbackAimPoint(source, firstCandidate)).toEqual(firstCandidate);
    // No measurable candidate yet: still point away from the source so the arrow is visible.
    expect(fallbackAimPoint(source, null)).toEqual({ x: 180, y: 90 });
    expect(fallbackAimPoint(null, null)).toBeNull();
  });

  it("renders the aim arrow on first paint, before the measurement effect", () => {
    const source = fakeElement({ left: 100, top: 300, width: 80, height: 110 }, { inBoard: true });
    const target = fakeElement({ left: 500, top: 180, width: 80, height: 110 }, { inBoard: true });
    stubAnchors({
      '[data-card-id="source"]': [source],
      '[data-card-id="target"]': [target],
    });

    const html = renderToStaticMarkup(
      <TargetArrowOverlay
        state={roomWithManualArrow()}
        viewerId="p1"
        aim={{
          active: true,
          sourceId: "source",
          sourceAnchor: "board",
          optionIds: new Set(["target"]),
          pinned: [],
        }}
      />,
    );
    expect(html).toContain('data-testid="strict-target-arrow"');
    expect(html).toContain('data-status="idle"');
    expect(html).toContain('data-target-id=""');
  });
});

function roomWithManualArrow(): Room {
  return {
    players: [
      { id: "p1", board: {} },
      { id: "p2", board: {} },
    ],
    targetArrowsByPlayer: {
      p1: [
        {
          sourceCardId: "source",
          targetCardId: "target",
          sourceAnchor: "board",
          targetAnchor: "board",
        },
      ],
    },
    rules: { chain: [] },
  } as unknown as Room;
}

describe("tracked arrow geometry stability", () => {
  it("keeps the last geometry through a one-frame anchor remount", () => {
    const room = roomWithManualArrow();
    const anchors = new Map([
      ["source", { x: 10, y: 20 }],
      ["target", { x: 210, y: 120 }],
    ]);
    const first = collectTrackedArrows(room, "p1", (id) => anchors.get(id) ?? null);
    expect(first).toHaveLength(1);
    expect(first[0]?.path).toContain("210.00 120.00");

    // The target card is between two zone DOM trees for one frame.
    anchors.delete("target");
    const remounted = collectTrackedArrows(room, "p1", (id) => anchors.get(id) ?? null, first);
    expect(remounted).toHaveLength(1);
    expect(remounted[0]?.path).toBe(first[0]?.path);
    expect(remounted[0]?.key).toBe(first[0]?.key);
  });

  it("drops geometry once the arrow is no longer part of the room", () => {
    const room = roomWithManualArrow();
    const first = collectTrackedArrows(room, "p1", (id) => ({ x: id === "source" ? 10 : 200, y: 20 }));
    room.targetArrowsByPlayer = { p1: [] };
    expect(collectTrackedArrows(room, "p1", () => null, first)).toEqual([]);
  });
});
