"use client";

import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

import type { CardInstance } from "@rift/protocol";

import { KeywordRulesPanel } from "../hover/KeywordRulesPanel";

const MARGIN = 12;
const RULES_WIDTH = 272;
const GAP = 14;

export interface HandZoomAnchor {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where the keyword-rules panel sits beside the hovered own-hand card (exported for tests). The
 * card itself is lifted and scaled in place by the hand fan; this only reserves the side panel.
 */
export function computeHandZoomLayout(
  anchor: HandZoomAnchor,
  viewport: { width: number; height: number },
  scale = 1,
) {
  const width = anchor.width * scale;
  const cx = anchor.left + anchor.width / 2;
  const left = cx - width / 2;
  const roomRight = viewport.width - (left + width) - MARGIN;
  const roomLeft = left - MARGIN;
  const rulesSide: "right" | "left" = roomRight >= roomLeft ? "right" : "left";
  const rulesW = Math.max(160, Math.min(RULES_WIDTH, (rulesSide === "right" ? roomRight : roomLeft) - GAP));
  const rulesLeft = Math.max(
    MARGIN,
    Math.min(rulesSide === "right" ? left + width + GAP : left - GAP - rulesW, viewport.width - rulesW - MARGIN),
  );
  return { left, width, rulesSide, rulesW, rulesLeft };
}

/**
 * MTG Arena style hand hover: the hovered card is enlarged in place by the fan; this layer only adds
 * the keyword rules beside it. Never interactive (pointer-events none) so hover stays on the slot.
 */
export function HandZoomLayer({
  card,
  anchor,
  scale = 1,
}: {
  card: CardInstance | null;
  anchor: HandZoomAnchor | null;
  scale?: number;
}) {
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === "undefined" ? 1280 : window.innerWidth,
    height: typeof window === "undefined" ? 720 : window.innerHeight,
  }));

  useLayoutEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const layout = card && anchor ? computeHandZoomLayout(anchor, viewport, scale) : null;
  if (!card || !layout || typeof document === "undefined") return null;

  return createPortal(
    <div
      data-hand-zoom="true"
      data-hand-zoom-card={card.id}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[2147483000]"
    >
      <div
        className="absolute"
        data-hand-zoom-rules="true"
        style={{ left: layout.rulesLeft, width: layout.rulesW, bottom: MARGIN, maxHeight: viewport.height * 0.5 }}
      >
        <KeywordRulesPanel
          card={card}
          className="hv-rules"
          style={{
            fontSize: "14px",
            background: "linear-gradient(180deg, var(--rb-surface-2, #15171b), var(--rb-surface, #0e0f12) 70%)",
            borderColor: "var(--rb-border-strong, rgba(200,170,110,0.45))",
          }}
        />
      </div>
    </div>,
    document.body,
  );
}
