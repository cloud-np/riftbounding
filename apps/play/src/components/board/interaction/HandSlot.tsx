"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { createTranslator } from "@rift/i18n";
import type { CardInstance } from "@rift/protocol";

import { GameCard } from "../card/GameCard";
import { hasHiddenKeyword } from "../card/keywords";
import type { CardSide } from "../card/types";
import { computeHandFan } from "../layout/board-metrics";
import { CARD_ASPECT } from "../layout/board-metrics";
import { hideAvailability, hideReasonText, hideTooltip } from "../strict/hide-actions";
import { useLocalGameSettings } from "../settings/settings-values";
import { useAnimationLevel } from "../theme/motion";
import { useBoardInteractionOptional } from "./context";
import type { GameActionIntent, BoardSlotProps } from "../slot-types";
import { playBoardSound } from "./sfx";
import type { HandZoomAnchor } from "./HandZoomLayer";

/** Own-hand cards render this much larger than board cards (MTG Arena style hand). */
export const HAND_CARD_SCALE = 2;
/** Fraction of the own-hand card height that rests below the hand's bottom edge. */
export const HAND_SINK = 0.46;
/** Hovered own-hand card: scale and extra lift on top of un-sinking it. */
export const HAND_HOVER_SCALE = 1.22;
export const HAND_HOVER_EXTRA_LIFT = 0.04;
import { HAND_FAN_SLOT_CLASS } from "../zones/HandFan";

const t = createTranslator("en");

export interface HandSlotProps extends BoardSlotProps {
  /** Which hand this rail renders; the slot contract itself is self-only. */
  owner?: CardSide;
}

function rootRem(): number {
  if (typeof document === "undefined") return 16;
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

export interface HandCardActionsProps {
  card: CardInstance;
  /** Strict `legalIntents.playableCardIds` member (always true in sandbox). */
  canPlay: boolean;
  /** The card has the Hidden keyword (811.1.b). */
  hidden: boolean;
  /** Hide is legal now (ignored when `hidden` is false). */
  hideEnabled: boolean;
  /** Why Hide is disabled, from `hideAvailability` + `hideReasonText`. */
  hideReason?: string;
  onPlay: () => void;
  onHide: () => void;
}

/**
 * 811.1.b: the hovered/zoomed own-hand card's Play + Hide strip. The Hide button exists for
 * every Hidden card; when hiding is illegal it stays visible, disabled, with the rules reason
 * (and the long Hidden reminder as its enabled tooltip).
 */
export function HandCardActions({
  card,
  canPlay,
  hidden,
  hideEnabled,
  hideReason,
  onPlay,
  onHide,
}: HandCardActionsProps) {
  if (!canPlay && !hidden) return null;
  return (
    <div
      data-hand-card-actions="true"
      data-card-id={card.id}
      className="pointer-events-auto absolute bottom-[calc(100%+0.75rem)] left-1/2 z-[120] flex w-max max-w-[13rem] -translate-x-1/2 flex-col items-center gap-[0.12rem]"
    >
      <div className="flex items-center gap-[0.18rem] rounded-[0.2rem] border border-[rgba(201,218,249,0.32)] bg-[rgba(8,16,34,0.96)] p-[0.14rem] shadow-[0_10px_22px_rgba(2,6,18,0.58),inset_0_1px_0_rgba(230,239,255,0.06)] backdrop-blur-xl">
        {canPlay ? (
          <button
            type="button"
            data-testid="hand-play-action"
            aria-label={t("sim.tablet.play") ?? "Play"}
            title={t("sim.tablet.play") ?? "Play"}
            className="pointer-events-auto inline-flex h-[1.5rem] items-center justify-center rounded-[0.14rem] border border-[rgba(139,222,189,0.55)] bg-[rgba(19,55,46,0.94)] px-[0.5rem] text-[0.56rem] font-bold uppercase tracking-[0.05em] text-[#c8f6e3] transition-colors hover:bg-[rgba(27,76,62,0.98)]"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onPlay();
            }}
          >
            {t("sim.tablet.play") ?? "Play"}
          </button>
        ) : null}
        {hidden ? (
          <button
            type="button"
            data-testid="hand-hide-action"
            data-hide-enabled={hideEnabled ? "true" : "false"}
            data-hide-disabled-reason={hideEnabled ? undefined : hideReason}
            aria-label={t("rules.ui.hide") ?? "Hide"}
            title={hideEnabled ? hideTooltip(t) : (hideReason ?? t("rules.ui.hide") ?? "Hide")}
            disabled={!hideEnabled}
            className="pointer-events-auto inline-flex h-[1.5rem] items-center justify-center rounded-[0.14rem] border border-[rgba(171,158,188,0.62)] bg-[rgba(41,32,49,0.95)] px-[0.5rem] text-[0.56rem] font-bold uppercase tracking-[0.05em] text-[#e7e0e8] transition-colors hover:bg-[rgba(58,45,69,0.98)] disabled:cursor-default disabled:border-[rgba(171,158,188,0.24)] disabled:bg-[rgba(28,25,30,0.9)] disabled:text-[#8b8390] disabled:opacity-70"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (!hideEnabled) return;
              onHide();
            }}
          >
            {t("rules.ui.hide") ?? "Hide"}
          </button>
        ) : null}
      </div>
      {hidden && !hideEnabled && hideReason ? (
        <span
          data-testid="hand-hide-reason"
          className="max-w-[13rem] rounded-[0.14rem] border border-[rgba(171,158,188,0.3)] bg-[rgba(28,25,30,0.94)] px-[0.34rem] py-[0.12rem] text-center text-[0.5rem] font-medium leading-[1.25] text-[#bcb3c4]"
        >
          {hideReason}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Interactive hand fan (`sX` / HandRail): exact `793143 l` geometry plus the
 * local hover raise, drag gap preview, per-card reveal privacy eye and the
 * hand-wide `HAND REVEALED` toggle.
 */
export function HandSlot({ state, viewerId, dispatch, owner = "self" }: HandSlotProps) {
  const interaction = useBoardInteractionOptional();
  const railRef = useRef<HTMLDivElement | null>(null);
  const [railWidthRem, setRailWidthRem] = useState<number | null>(null);
  const [layoutCardWidthRem, setLayoutCardWidthRem] = useState(5.2);
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
  const leaveTimerRef = useRef<number | null>(null);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      pointerRef.current = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);
  useEffect(() => () => { if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current); }, []);
  const [hoverAnchor, setHoverAnchor] = useState<HandZoomAnchor | null>(null);
  const { cardSizePercent } = useLocalGameSettings();
  const animationLevel = useAnimationLevel();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const board = document.querySelector<HTMLElement>(".gb-board");
    if (!board) return;
    const rem = rootRem();
    const style = getComputedStyle(board);
    const raw = style.getPropertyValue("--card-width").trim();
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      const baseRem = raw.endsWith("rem") ? parsed : parsed / rem;
      // Original `793143 Q`: touch hand rails scale the card and add the
      // fixed 0.65/1.392857rem exhaust allowance.
      const touch = board.dataset.tabletLayout === "true";
      const handScale = touch
        ? Number.parseFloat(style.getPropertyValue("--tablet-hand-card-scale")) || 1
        : 1;
      const base = touch ? baseRem * handScale + 0.65 / CARD_ASPECT : baseRem;
      setLayoutCardWidthRem(owner === "self" && !touch ? base * HAND_CARD_SCALE : base);
    }
  }, [railWidthRem, cardSizePercent, owner]);

  const player = state.players.find((candidate) => candidate.id === viewerId);
  const opponent = state.players.find(
    (candidate) => candidate.id !== viewerId && !candidate.leftAt,
  );
  const handOwner = owner === "self" ? player : opponent;
  const hand = handOwner?.board?.hand ?? [];
  const allCardsRevealed =
    hand.length > 0 &&
    hand.every(
      (card) =>
        !!card.revealedToOpponent ||
        (owner === "opponent" && !!card.revealedToPlayerIds?.includes(viewerId)),
    );
  const viewerRevealed =
    owner === "opponent" &&
    (!!opponent?.board?.handRevealToOpponent ||
      !!opponent?.board?.handRevealedToPlayerIds?.includes(viewerId));
  const handRevealed =
    (owner === "self" ? !!player?.board?.handRevealToOpponent : viewerRevealed) || allCardsRevealed;
  const strictLocked = !!interaction?.strictView && !interaction?.strictManual;
  const revealDisabled =
    owner === "opponent" || !interaction?.canAct || state.phase !== "in_game" || strictLocked;

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const measure = () => {
      const width = rail.getBoundingClientRect().width;
      if (width > 0) setRailWidthRem(width / rootRem());
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [hand.length]);

  const drag = interaction?.drag;
  const handDragActive = !!drag?.active;
  const isSourceHand = handDragActive && drag?.sourceZone === "hand" && drag?.sourceOwner === owner;
  const previewGapIndex =
    handDragActive &&
    drag?.overZone === "hand" &&
    drag?.overOwner === owner &&
    drag?.toIndex !== null
      ? drag.toIndex
      : undefined;
  const fan = computeHandFan({
    cards: hand,
    layoutCardWidthRem,
    railWidthRem: railWidthRem ?? undefined,
    maxRailWidthRem: railWidthRem ?? undefined,
    previewGapIndex,
    layoutHoldingCardId: isSourceHand ? (drag?.sourceCardId ?? undefined) : undefined,
    hiddenSourceCardId: isSourceHand ? (drag?.sourceCardId ?? undefined) : undefined,
    remoteHoveredCardId: handDragActive ? null : hoveredCardId,
  });

  const activeHoverId = handDragActive ? null : hoveredCardId;
  const hoveredIndex = activeHoverId ? fan.slots.findIndex((slot) => slot.card.id === activeHoverId) : -1;
  const hoveredCard = owner === "self" && activeHoverId
    ? (hand.find((card) => card.id === activeHoverId) ?? null)
    : null;
  const hoveredHidden = !!hoveredCard && hasHiddenKeyword(hoveredCard);
  const hoveredHide = useMemo(() => {
    if (!hoveredCard || !hoveredHidden || !interaction?.canAct || !interaction.strictView) return null;
    return hideAvailability(
      state,
      interaction.strictView.actorId,
      hoveredCard.id,
      interaction.strictView.legal,
    );
  }, [hoveredCard?.id, hoveredHidden, interaction?.canAct, interaction?.strictView, state]);
  const hoveredHideReason = hoveredHide ? hideReasonText(t, hoveredHide) : undefined;
  const hoveredHideEnabled =
    owner === "self" && hoveredHidden && (interaction?.strictView ? !!hoveredHide?.canHide : true);
  const hoveredPlayable =
    owner === "self" &&
    !!hoveredCard &&
    !!interaction?.canAct &&
    (!interaction.strictView || interaction.strictView.playableCardIds.has(hoveredCard.id));
  /** Neighbours of the hovered card part to make room for its enlarged, raised copy. */
  const spreadFor = (index: number): string | undefined => {
    if (hoveredIndex < 0 || index === hoveredIndex) return undefined;
    const distance = Math.abs(index - hoveredIndex);
    const near = owner === "self" ? 0.32 : 0.22;
    const amount = Math.max(0, near - 0.1 * (distance - 1)) * fan.cardWidthRem;
    return `${(index > hoveredIndex ? 1 : -1) * amount}rem`;
  };

  const dropHandlers = interaction?.getDropZoneHandlers("hand", owner);
  const revealedForCard = (card: CardInstance): boolean => {
    if (owner === "self") return handRevealed || !!card.revealedToOpponent;
    return (
      handRevealed || !!card.revealedToOpponent || !!card.revealedToPlayerIds?.includes(viewerId)
    );
  };

  return (
    <section
      data-drop-zone-root="hand"
      data-ordered-drop-preview-index={previewGapIndex ?? -1}
      data-zone-owner={owner}
      // The enlarged own hand overlaps the base row: only the cards themselves (and the reveal
      // toggle) take the pointer, so base cards behind the hand band stay clickable. Drag events
      // from the cards still bubble to this section's drop handlers.
      className={
        "w-full min-h-0 border-none bg-transparent p-0 flex items-end justify-center shadow-none " +
        (owner === "self" && !handDragActive ? "pointer-events-none" : "pointer-events-auto")
      }
      {...dropHandlers}
    >
      <div
        ref={railRef}
        className="handRail min-h-0 min-w-0 relative block w-full h-(--card-height) overflow-visible p-0 rounded-none"
        data-hand-drag-active={handDragActive ? "true" : "false"}
        data-zone-owner={owner}
        data-hand-fan-presentation="standard"
        data-anim={animationLevel}
        data-hand-presentation-rail-width-rem={railWidthRem ?? undefined}
        style={
          owner === "self"
            ? { ...fan.railStyle, transform: `translateY(calc(var(--card-height) * ${HAND_SINK}))` }
            : fan.railStyle
        }
        onContextMenu={(event) => {
          if (event.shiftKey) return;
          event.preventDefault();
          interaction?.handleZoneContextMenu("hand", owner, event);
        }}
      >
        <div className="pointer-events-none absolute inset-0 z-40 overflow-visible">
          {fan.slots.map((slot, slotIndex) => {
            const card = slot.card as CardInstance;
            const hovered = hoveredIndex === slotIndex;
            const faceDown = owner === "opponent" && !revealedForCard(card);
            return (
              <div
                key={card.id}
                className={
                  HAND_FAN_SLOT_CLASS +
                  (slot.isHiddenSourceCard ? " invisible" : "") +
                  (handDragActive ? " pointer-events-none" : "")
                }
                style={{
                  ...slot.style,
                  ...(hovered
                    ? {
                        zIndex: 90,
                        ["--fan-hover-raise" as string]:
                          owner === "self"
                            ? `calc(var(--card-height) * -${HAND_SINK + HAND_HOVER_EXTRA_LIFT})`
                            : "calc(var(--card-height) * -0.08)",
                        ["--fan-rotate" as string]: "0deg",
                        ["--hand-scale" as string]: owner === "self" ? HAND_HOVER_SCALE : 1.06,
                      }
                    : { ["--hand-spread" as string]: spreadFor(slotIndex) }),
                }}
                data-hand-hovered={hovered ? "true" : undefined}
                data-card-id={card.id}
                onPointerEnter={(event) => {
                  if (event.pointerType !== "mouse" && event.pointerType) return;
                  if (leaveTimerRef.current !== null) {
                    window.clearTimeout(leaveTimerRef.current);
                    leaveTimerRef.current = null;
                  }
                  setHoveredCardId(card.id);
                  if (owner === "self") {
                    const rect = event.currentTarget.getBoundingClientRect();
                    setHoverAnchor({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
                  }
                  if (hand.length > 0) playBoardSound("card_hover");
                }}
                onPointerLeave={(event) => {
                  if (event.pointerType !== "mouse" && event.pointerType) return;
                  // Short grace: the neighbour spread moves slots under the pointer, so the leave can
                  // fire before the next enter. Only clear if no other card was entered meanwhile.
                  if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
                  const leavingId = card.id;
                  const settle = () => {
                    leaveTimerRef.current = null;
                    if (owner === "self") {
                      // Still inside the hand band (spread moved a slot under a stationary pointer
                      // before its enter fired)? Resolve the slot from the pointer instead of closing.
                      const pt = pointerRef.current;
                      const rail = railRef.current;
                      if (pt && rail) {
                        const slots = Array.from(rail.querySelectorAll<HTMLElement>(".handFanSlot[data-card-id]"));
                        const hit = slots.find((el) => {
                          const r = el.getBoundingClientRect();
                          return pt.x >= r.left && pt.x <= r.right && pt.y >= r.top - 8 && pt.y <= r.bottom + 8;
                        });
                        if (hit?.dataset.cardId) {
                          const r = hit.getBoundingClientRect();
                          setHoverAnchor({ left: r.left, top: r.top, width: r.width, height: r.height });
                          setHoveredCardId(hit.dataset.cardId);
                          return;
                        }
                      }
                    }
                    setHoveredCardId((current) => (current === leavingId ? null : current));
                  };
                  leaveTimerRef.current = window.setTimeout(settle, owner === "self" ? 140 : 0);
                }}
              >
                <div
                  className="relative w-full h-full"
                  data-hover-preview-anchor="true"
                  data-preview-landscape="false"
                  data-preview-rotation="0"
                  data-card-id={card.id}
                  data-drop-zone="hand"
                >
                  <GameCard
                    card={card}
                    zone="hand"
                    owner={owner}
                    profile="hand"
                    faceDown={faceDown}
                    backSlot="landscape"
                    exhausted={false}
                    labels={card.customLabels}
                    readOnly={!interaction}
                    onCardEvent={interaction?.handleCardEvent}
                    draggable={!!interaction?.canAct && owner === "self"}
                    selected={interaction?.selectedCardIds.has(card.id)}
                    targetable={interaction?.targetableCardIds.has(card.id)}
                    playable={!!interaction?.strictView?.playableCardIds.has(card.id)}
                  />
                </div>
                {owner === "self" && hovered && !faceDown && interaction?.canAct &&
                (hoveredPlayable || hoveredHidden) ? (
                  <HandCardActions
                    card={card}
                    canPlay={hoveredPlayable}
                    hidden={hoveredHidden}
                    hideEnabled={hoveredHideEnabled}
                    hideReason={hoveredHideReason}
                    onPlay={() => interaction.playCard("hand", card, "self")}
                    onHide={() => interaction.hideCard("hand", card, "self")}
                  />
                ) : null}
              </div>
            );
          })}
          {fan.gapStyle ? (
            <div
              className="handFanSlot pointer-events-none absolute left-1/2 top-0 flex items-start w-(--card-width) h-(--card-height) origin-[center_bottom] transform-[translate(calc(-50%+var(--fan-offset-x,0rem)),calc(var(--fan-translate-y,0px)+var(--fan-hover-raise,0px)))_rotate(var(--fan-rotate,0deg))] transition-transform duration-300 ease-[cubic-bezier(0.22,0.8,0.3,1)] motion-reduce:transition-none"
              style={fan.gapStyle}
              aria-hidden="true"
            >
              <div className="w-(--card-width) h-(--card-height) rounded-(--card-radius-tight) border border-dashed border-[rgba(120,221,183,0.4)] bg-[rgba(120,221,183,0.06)] opacity-60" />
            </div>
          ) : null}
        </div>

        {owner === "self" && !strictLocked ? (
          <button
            type="button"
            disabled={revealDisabled}
            aria-pressed={handRevealed}
            aria-label={
              handRevealed
                ? (t("sim.hideHandFromOpponent") ?? "Hide hand from opponent")
                : (t("sim.revealHand") ?? "Reveal Hand")
            }
            title={
              handRevealed
                ? (t("sim.hideHandFromOpponent") ?? "Hide hand from opponent")
                : (t("sim.revealHand") ?? "Reveal Hand")
            }
            data-hand-reveal-toggle="true"
            className={
              "handRevealButton group/action pointer-events-auto absolute right-[-1.85rem] top-1/2 z-60 inline-flex h-[1.65rem] w-[1.65rem] -translate-y-1/2 items-center justify-center rounded-full border shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_5px_12px_rgba(3,8,18,0.24)] backdrop-blur-md transition-colors " +
              (handRevealed
                ? "border-[rgba(125,218,237,0.58)] bg-[rgba(38,94,112,0.9)] text-[#e8fbff]"
                : "border-[rgba(181,205,234,0.28)] bg-[rgba(18,31,51,0.8)] text-[#cfe2f7] hover:border-[rgba(204,226,249,0.42)] hover:bg-[rgba(29,47,72,0.84)]")
            }
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              playBoardSound("ui_click");
              (interaction?.sendIntent ?? dispatch)({
                type: "set_hand_reveal",
                reveal: !handRevealed,
              } as GameActionIntent);
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4" aria-hidden="true">
              <path
                d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>
        ) : null}
      </div>
    </section>
  );
}
