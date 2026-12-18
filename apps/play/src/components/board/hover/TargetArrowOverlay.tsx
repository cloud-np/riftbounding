"use client";

import { useEffect, useId, useRef, useState } from "react";

import type { Room, TargetArrow } from "@rift/protocol";

import { useAnimationLevel } from "../theme/motion";
import { buildArrowGeometry, type Point } from "./arrow-geometry";
import { playerColorFor, playerColorKeyFor } from "./player-colors";

export interface ResolvedArrow {
  /** Stable identity for re-render/layout-change fallback (not part of the public room model). */
  key?: string;
  owner: "self" | "opponent";
  playerId: string;
  playerColorKey?: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  /** Quadratic Bezier control point (the filled arrow is rebuilt from it). */
  ctrlX: number;
  ctrlY: number;
  path: string;
}

export interface StrictAimTarget {
  targetId: string;
  index: number;
}

export interface StrictAimArrow {
  active: boolean;
  sourceId: string;
  sourceAnchor: "board" | "chain";
  optionIds: ReadonlySet<string>;
  /** Multi-target selection: source → each pinned target, with a 1-based badge. */
  pinned?: readonly StrictAimTarget[];
}

export interface AnchorRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface AnchorCandidate {
  rect: AnchorRect;
  /** A board copy beats a portal/overlay copy of the same card. */
  inBoard?: boolean;
  ariaHidden?: boolean;
  inViewport?: boolean;
}

function centreOf(rect: AnchorRect): Point {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function anchorCandidateIndex(candidates: readonly AnchorCandidate[]): number {
  let best = -1;
  let bestScore = -Infinity;
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index]!;
    const { left, top, width, height } = candidate.rect;
    if (
      !Number.isFinite(left) ||
      !Number.isFinite(top) ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width <= 0.5 ||
      height <= 0.5
    ) {
      continue;
    }
    // Prefer a live board card over a hidden/flying/zoomed copy, then an on-screen copy. Area
    // only breaks ties (the outer card wrapper and its button share a centre).
    const score =
      (candidate.inBoard ? 8 : 0) +
      (candidate.inViewport ? 4 : 0) +
      (candidate.ariaHidden ? 0 : 2) +
      Math.min(1, (width * height) / 1_000_000);
    if (score > bestScore) {
      best = index;
      bestScore = score;
    }
  }
  return best;
}

/** Pick the most reliable visible anchor among duplicate DOM copies (exported for tests). */
export function pickAnchorCenter(candidates: readonly AnchorCandidate[]): Point | null {
  const index = anchorCandidateIndex(candidates);
  return index < 0 ? null : centreOf(candidates[index]!.rect);
}

function elementCenter(element: HTMLElement | null): Point | null {
  if (!element) return null;
  return pickAnchorCenter([{ rect: element.getBoundingClientRect() }]);
}

function anchorCandidateForElement(element: HTMLElement): AnchorCandidate {
  const rect = element.getBoundingClientRect();
  const viewport =
    typeof window === "undefined"
      ? null
      : { width: window.innerWidth, height: window.innerHeight };
  return {
    rect,
    inBoard: !!element.closest(".gb-board"),
    ariaHidden: !!element.closest('[aria-hidden="true"]'),
    inViewport:
      !!viewport &&
      rect.right > 0 &&
      rect.bottom > 0 &&
      rect.left < viewport.width &&
      rect.top < viewport.height,
  };
}

function cssEscape(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") return CSS.escape(value);
  return value.replace(/["\\]/g, "\\$&");
}

/** DOM selectors that can carry one arrow endpoint (exported for tests). */
export function anchorSelectorsFor(id: string, anchor: "board" | "chain"): string[] {
  const escaped = cssEscape(id);
  return anchor === "chain"
    ? [
        `[data-chain-entry-id="${escaped}"]`,
        `[data-chain-card-id="${escaped}"]`,
        `[data-card-id="${escaped}"]`,
      ]
    : [
        `[data-card-id="${escaped}"]`,
        `[data-attached-card-id="${escaped}"]`,
        `[data-battlefield-marker="${escaped}"]`,
        `[data-drop-zone-root="${escaped}"]`,
        `[data-target-player-id="${escaped}"]`,
      ];
}

function anchorElementForId(id: string, anchor: "board" | "chain"): HTMLElement | null {
  if (typeof document === "undefined") return null;
  for (const selector of anchorSelectorsFor(id, anchor)) {
    const elements = Array.from(document.querySelectorAll<HTMLElement>(selector));
    if (elements.length === 0) continue;
    const candidates = elements.map((element) => anchorCandidateForElement(element));
    const index = anchorCandidateIndex(candidates);
    if (index >= 0) return elements[index]!;
  }
  return null;
}

/** Centre of the best visible DOM copy for an id (exported for tests). */
export function anchorForId(id: string, anchor: "board" | "chain"): Point | null {
  return elementCenter(anchorElementForId(id, anchor));
}

/**
 * Option ids named by one DOM anchor. Cards include attached gear (fan-out), battlefields and
 * player seats each expose one of these data attributes.
 */
export function aimTargetIdsForElement(element: HTMLElement | null): string[] {
  if (!element) return [];
  const ids: string[] = [];
  const add = (value: string | undefined) => {
    if (value && !ids.includes(value)) ids.push(value);
  };
  add(element.dataset.cardId);
  add(element.dataset.attachedCardId);
  add(element.dataset.battlefieldMarker);
  add(element.dataset.dropZoneRoot);
  add(element.dataset.targetPlayerId);
  const card = element.closest<HTMLElement>("[data-card-id]");
  if (card) add(card.dataset.cardId);
  const attached = element.closest<HTMLElement>("[data-attached-card-id]");
  if (attached) add(attached.dataset.attachedCardId);
  const marker = element.closest<HTMLElement>("[data-battlefield-marker]");
  if (marker) add(marker.dataset.battlefieldMarker);
  const zone = element.closest<HTMLElement>("[data-drop-zone-root]");
  if (zone) add(zone.dataset.dropZoneRoot);
  const player = element.closest<HTMLElement>("[data-target-player-id]");
  if (player) add(player.dataset.targetPlayerId);
  return ids;
}

function hiddenCardIds(room: Room): Set<string> {
  const ids = new Set<string>();
  for (const player of room.players) {
    const board = player.board as unknown as Record<string, unknown> | undefined;
    if (!board) continue;
    for (const value of Object.values(board)) {
      if (!Array.isArray(value)) continue;
      for (const card of value as Array<{ id?: string; hidden?: boolean; isPlaceholder?: boolean }>) {
        if (card?.id && (card.hidden || card.isPlaceholder)) ids.add(card.id);
      }
    }
  }
  return ids;
}

function chainTargetIds(choices: Record<string, unknown>): string[] {
  const ids: string[] = [];
  for (const [key, value] of Object.entries(choices)) {
    if (key !== "target" && !key.startsWith("target:")) continue;
    for (const id of Array.isArray(value) ? value : [value]) {
      if (typeof id === "string" && id.length > 0 && !ids.includes(id)) ids.push(id);
    }
  }
  return ids;
}

/** Pure aim resolution: snap to the first candidate id that is a prompt option. */
export function aimTargetForIds(
  candidateIds: readonly string[],
  optionIds: ReadonlySet<string>,
): { targetId: string | null; status: "valid" | "invalid" | "none" } {
  const targetId = candidateIds.find((id) => optionIds.has(id)) ?? null;
  if (targetId) return { targetId, status: "valid" };
  return { targetId: null, status: candidateIds.length > 0 ? "invalid" : "none" };
}

export { chainTargetIds };

interface ChainArrowSpec {
  key: string;
  owner: "self" | "opponent";
  playerId: string;
  playerColorKey?: string;
  sourceId: string;
  sourceAnchor: "board" | "chain";
  fallbackSourceId: string;
  fallbackSourceAnchor: "board" | "chain";
  targetId: string;
  targetAnchor: "board";
}

function chainArrowSpecs(state: Room, viewerId: string): ChainArrowSpec[] {
  const out: ChainArrowSpec[] = [];
  const hiddenIds = hiddenCardIds(state);
  for (const item of state.rules?.chain ?? []) {
    // Triggered/activated abilities act from their permanent; a played card acts from its chain
    // entry. Fall back to the chain card when the source permanent already left the board.
    const abilitySource = item.kind === "triggered" || item.kind === "activated" || item.origin === "trigger";
    const sourceId = abilitySource && item.sourceObjectId ? item.sourceObjectId : item.id;
    const sourceAnchor: "board" | "chain" =
      abilitySource && item.sourceObjectId ? "board" : "chain";
    const controllerIndex = state.players.findIndex((player) => player.id === item.controller);
    const playerColorKey = playerColorKeyFor(controllerIndex);
    for (const targetId of chainTargetIds(item.choices as Record<string, unknown>)) {
      if (hiddenIds.has(targetId)) continue;
      out.push({
        key: `chain:${item.id}:${targetId}`,
        owner: item.controller === viewerId ? "self" : "opponent",
        playerId: item.controller,
        playerColorKey,
        sourceId,
        sourceAnchor,
        fallbackSourceId: item.id,
        fallbackSourceAnchor: "chain",
        targetId,
        targetAnchor: "board",
      });
    }
  }
  return out;
}

/** Passive public targeting arrows for chosen chain targets (both viewers). */
export function collectChainTargetArrows(
  state: Room,
  viewerId: string,
  anchorFor: (id: string, anchor: "board" | "chain") => Point | null,
): ResolvedArrow[] {
  const out: ResolvedArrow[] = [];
  for (const spec of chainArrowSpecs(state, viewerId)) {
    const start =
      anchorFor(spec.sourceId, spec.sourceAnchor) ??
      anchorFor(spec.fallbackSourceId, spec.fallbackSourceAnchor);
    if (!start) continue;
    const end = anchorFor(spec.targetId, spec.targetAnchor);
    if (!end) continue;
    out.push({
      owner: spec.owner,
      playerId: spec.playerId,
      playerColorKey: spec.playerColorKey,
      ...curve(start, end),
    });
  }
  return out;
}

function curve(start: { x: number; y: number }, end: { x: number; y: number }) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  const bend = Math.min(110, Math.max(24, 0.2 * length));
  const controlX = start.x + 0.5 * dx + (length > 0.001 ? (-dy / length) * bend : 0);
  const controlY = start.y + 0.5 * dy + (length > 0.001 ? (dx / length) * bend : -1);
  return {
    startX: start.x,
    startY: start.y,
    endX: end.x,
    endY: end.y,
    ctrlX: controlX,
    ctrlY: controlY,
    path: `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} Q ${controlX.toFixed(2)} ${controlY.toFixed(2)} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
  };
}

/**
 * Resolve every persistent arrow (manual target arrows + public chain targets) for one room
 * snapshot. `previous` keeps the last known geometry when an anchor is temporarily missing during
 * a zone remount, so a live arrow does not blink out between two DOM trees.
 */
export function collectTrackedArrows(
  state: Room,
  viewerId: string,
  anchorFor: (id: string, anchor: "board" | "chain") => Point | null,
  previous: readonly ResolvedArrow[] = [],
): ResolvedArrow[] {
  const next: ResolvedArrow[] = [];
  const previousByKey = new Map(
    previous.flatMap((arrow) => (arrow.key ? ([[arrow.key, arrow]] as const) : [])),
  );
  const groups = state.targetArrowsByPlayer ?? {};
  for (const [playerId, list] of Object.entries(groups)) {
    const playerIndex = state.players.findIndex((player) => player.id === playerId);
    const owner: "self" | "opponent" = playerId === viewerId ? "self" : "opponent";
    const playerColorKey = playerColorKeyFor(playerIndex);
    for (const arrow of list as TargetArrow[]) {
      const key = `manual:${playerId}:${arrow.sourceCardId}:${arrow.sourceAnchor}:${arrow.targetCardId}:${arrow.targetAnchor}`;
      const start = anchorFor(arrow.sourceCardId, arrow.sourceAnchor);
      const end = anchorFor(arrow.targetCardId, arrow.targetAnchor);
      if (!start || !end) {
        const cached = previousByKey.get(key);
        if (cached) next.push(cached);
        continue;
      }
      next.push({ key, owner, playerId, playerColorKey, ...curve(start, end) });
    }
  }
  for (const spec of chainArrowSpecs(state, viewerId)) {
    const start =
      anchorFor(spec.sourceId, spec.sourceAnchor) ??
      anchorFor(spec.fallbackSourceId, spec.fallbackSourceAnchor);
    const end = anchorFor(spec.targetId, spec.targetAnchor);
    if (!start || !end) {
      const cached = previousByKey.get(spec.key);
      if (cached) next.push(cached);
      continue;
    }
    next.push({
      key: spec.key,
      owner: spec.owner,
      playerId: spec.playerId,
      playerColorKey: spec.playerColorKey,
      ...curve(start, end),
    });
  }
  return next;
}

/**
 * Endpoint used before the first pointer event (or on keyboard/touch paths): aim at the first
 * valid candidate when one can be measured, else a small offset from the source, so the arrow is
 * visible as soon as the prompt opens.
 */
export function fallbackAimPoint(source: Point | null, firstCandidate: Point | null): Point | null {
  if (firstCandidate) return { ...firstCandidate };
  if (source) return { x: source.x + 140, y: source.y };
  return null;
}

function firstOptionAnchorFor(optionIds: ReadonlySet<string>): Point | null {
  const first = optionIds.values().next().value as string | undefined;
  return first ? (anchorForId(first, "board") ?? anchorForId(first, "chain")) : null;
}

function samePoint(a: Point | null | undefined, b: Point | null | undefined): boolean {
  if (!a || !b) return a === b;
  return a.x === b.x && a.y === b.y;
}

function sameAimState(a: AimState | null, b: AimState | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.targetId === b.targetId &&
    a.idle === b.idle &&
    samePoint(a.snap, b.snap)
  );
}

function samePinned(a: readonly PinnedResolved[], b: readonly PinnedResolved[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((entry, index) => {
    const other = b[index]!;
    return (
      entry.targetId === other.targetId &&
      entry.index === other.index &&
      samePoint(entry.start, other.start) &&
      samePoint(entry.end, other.end)
    );
  });
}

function sameResolvedArrows(a: readonly ResolvedArrow[], b: readonly ResolvedArrow[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((arrow, index) => {
    const other = b[index]!;
    return (
      arrow.key === other.key &&
      arrow.path === other.path &&
      arrow.playerId === other.playerId &&
      arrow.owner === other.owner &&
      arrow.playerColorKey === other.playerColorKey
    );
  });
}

export interface TargetArrowOverlayProps {
  state: Room;
  viewerId: string;
  live?: boolean;
  /** Strict targeting: source, option set and pinned multi-targets. */
  aim?: StrictAimArrow | null;
}

interface AimState {
  x: number;
  y: number;
  targetId: string | null;
  snap: Point | null;
  /** No pointer has been seen yet: draw a neutral arrow, not an invalid-target X. */
  idle: boolean;
}

interface AimSourceState {
  id: string;
  anchor: "board" | "chain";
  point: Point;
}

interface PinnedResolved {
  targetId: string;
  index: number;
  start: Point;
  end: Point;
  curve: ReturnType<typeof curve>;
}

/**
 * Target-arrow SVG layer: a tapered, dark-outlined arrow (gradient fill, spearhead on the curve
 * tangent) with animated energy flowing source -> target, a lock-on ring on a valid snap and a
 * shaking X on an invalid one. Quadratic Bezier anchors/snapping are unchanged.
 */
export function TargetArrowOverlay({ state, viewerId, live = false, aim = null }: TargetArrowOverlayProps) {
  const [arrows, setArrows] = useState<ResolvedArrow[]>([]);
  const [aimState, setAimState] = useState<AimState | null>(null);
  const [aimSource, setAimSource] = useState<AimSourceState | null>(null);
  const [pinnedGeometry, setPinnedGeometry] = useState<PinnedResolved[]>([]);
  const pinnedGeometryRef = useRef<PinnedResolved[]>([]);
  const previousArrowsRef = useRef<ResolvedArrow[]>([]);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  // Reduced / Off (or the OS setting) draws a static arrow: no flowing energy, pulse or shake.
  const motion = useAnimationLevel();
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);

  // Keep the last cursor position even while no prompt is open: the arrow can then appear the
  // instant a prompt opens (the click that opened it is already in the past).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const track = (event: PointerEvent | MouseEvent) => {
      lastPointerRef.current = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener("pointermove", track, true);
    window.addEventListener("pointerdown", track, true);
    return () => {
      window.removeEventListener("pointermove", track, true);
      window.removeEventListener("pointerdown", track, true);
    };
  }, []);

  // Aim geometry is re-measured continuously while the prompt is open. A one-shot measure misses
  // cards mounted after the prompt (chain stack spring, zone remounts, sidebar transitions) and
  // leaves the arrow pointing at stale coordinates.
  useEffect(() => {
    if (!aim?.active || typeof window === "undefined") {
      setAimState(null);
      setAimSource(null);
      pinnedGeometryRef.current = [];
      setPinnedGeometry([]);
      return;
    }
    let frame = 0;
    let lastMeasure = 0;
    let disposed = false;
    let cursor: Point | null = lastPointerRef.current ? { ...lastPointerRef.current } : null;
    let currentSource = anchorForId(aim.sourceId, aim.sourceAnchor);
    const firstCandidate = firstOptionAnchorFor(aim.optionIds);

    const measure = () => {
      if (disposed) return;
      const source = anchorForId(aim.sourceId, aim.sourceAnchor);
      if (source) currentSource = source;
      setAimSource((previous) => {
        if (!currentSource) {
          return previous &&
            previous.id === aim.sourceId &&
            previous.anchor === aim.sourceAnchor
            ? previous
            : null;
        }
        if (
          previous &&
          previous.id === aim.sourceId &&
          previous.anchor === aim.sourceAnchor &&
          samePoint(previous.point, currentSource)
        ) {
          return previous;
        }
        return { id: aim.sourceId, anchor: aim.sourceAnchor, point: currentSource };
      });

      const previousPinned = pinnedGeometryRef.current;
      const nextPinned: PinnedResolved[] = [];
      for (const entry of aim.pinned ?? []) {
        const end = anchorForId(entry.targetId, "board");
        if (currentSource && end) {
          nextPinned.push({
            targetId: entry.targetId,
            index: entry.index,
            start: currentSource,
            end,
            curve: curve(currentSource, end),
          });
        } else {
          // A target can be between two zone mounts for a frame; keep its last known arrow.
          const previous = previousPinned.find(
            (candidate) => candidate.targetId === entry.targetId && candidate.index === entry.index,
          );
          if (previous) nextPinned.push(previous);
        }
      }
      pinnedGeometryRef.current = nextPinned;
      setPinnedGeometry((previous) => (samePinned(previous, nextPinned) ? previous : nextPinned));

      let nextAim: AimState | null = null;
      if (cursor) {
        const element = document.elementFromPoint(cursor.x, cursor.y) as HTMLElement | null;
        const resolved = aimTargetForIds(aimTargetIdsForElement(element), aim.optionIds);
        const targetId = resolved.targetId;
        const anchorElement = targetId ? anchorElementForId(targetId, "board") : null;
        const snap = targetId ? elementCenter(anchorElement ?? element) : null;
        nextAim = { x: cursor.x, y: cursor.y, targetId, snap, idle: false };
      } else {
        // Keyboard/touch/no-pointer path: still draw an arrow immediately.
        const fallback = fallbackAimPoint(currentSource, firstCandidate);
        nextAim = fallback
          ? { x: fallback.x, y: fallback.y, targetId: null, snap: null, idle: true }
          : null;
      }
      setAimState((previous) => (sameAimState(previous, nextAim) ? previous : nextAim));
    };

    const loop = (now: number) => {
      if (disposed) return;
      if (now - lastMeasure >= 33) {
        lastMeasure = now;
        measure();
      }
      frame = window.requestAnimationFrame(loop);
    };
    const onPointer = (event: MouseEvent) => {
      cursor = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener("pointermove", onPointer, true);
    window.addEventListener("pointerdown", onPointer, true);
    // The chain card is a native-draggable source: once the browser starts the drag, pointer events
    // stop and only drag events carry the pointer position.
    window.addEventListener("dragover", onPointer, true);
    window.addEventListener("drag", onPointer, true);
    measure();
    frame = window.requestAnimationFrame(loop);
    return () => {
      disposed = true;
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointer, true);
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("dragover", onPointer, true);
      window.removeEventListener("drag", onPointer, true);
    };
  }, [aim]);

  useEffect(() => {
    const trackedArrows =
      Object.values(state.targetArrowsByPlayer ?? {}).some((list) => list.length > 0) ||
      chainArrowSpecs(state, viewerId).length > 0;
    if (!trackedArrows) {
      previousArrowsRef.current = [];
      setArrows((previous) => (previous.length === 0 ? previous : []));
      return;
    }
    let frame = 0;
    let lastMeasure = 0;
    let disposed = false;
    const measure = () => {
      if (disposed) return;
      const next = collectTrackedArrows(state, viewerId, anchorForId, previousArrowsRef.current);
      previousArrowsRef.current = next;
      setArrows((previous) => (sameResolvedArrows(previous, next) ? previous : next));
    };
    // Keep measuring while any arrow is live. The old 450 ms burst stopped before chain-stack
    // springs/sidebar transitions finished, so arrows appeared or disappeared depending on timing.
    const loop = (now: number) => {
      if (disposed) return;
      if (now - lastMeasure >= 33) {
        lastMeasure = now;
        measure();
      }
      frame = window.requestAnimationFrame(loop);
    };
    measure();
    frame = window.requestAnimationFrame(loop);
    return () => {
      disposed = true;
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [state, viewerId, live]);

  // First paint before the measurement effect runs: resolve the DOM anchors synchronously when they
  // already exist (a trigger's board permanent is usually there; chain entries mount in the same
  // commit and are picked up by the effect a frame later).
  const renderSource = aim?.active ? anchorForId(aim.sourceId, aim.sourceAnchor) : null;
  const renderFallback =
    aim?.active && renderSource
      ? fallbackAimPoint(renderSource, firstOptionAnchorFor(aim.optionIds))
      : null;
  const aimStart =
    aim?.active &&
    aimSource &&
    aimSource.id === aim.sourceId &&
    aimSource.anchor === aim.sourceAnchor
      ? aimSource.point
      : renderSource;
  const aimEnd = aimState
    ? (aimState.snap ?? { x: aimState.x, y: aimState.y })
    : renderFallback;
  const aimCurve = aimStart && aimEnd ? curve(aimStart, aimEnd) : null;
  const pinnedArrows = aim?.active ? pinnedGeometry : [];
  const aimIdle = aimState ? aimState.idle : !aimState && !!renderFallback;
  const aimStatus = aimState?.targetId ? "valid" : aimIdle ? "idle" : "invalid";

  if (arrows.length === 0 && !aimCurve && pinnedArrows.length === 0) return null;

  return (
    <svg
      className="rb-target-arrows pointer-events-none fixed inset-0 z-[2147483600] h-screen w-screen"
      data-arrow-motion={motion}
      aria-hidden="true"
    >
      {aimCurve ? (
        <g
          data-testid="strict-target-arrow"
          data-status={aimStatus}
          data-target-id={aimState?.targetId ?? ""}
          data-idle={aimIdle ? "true" : undefined}
        >
          <ArrowGlyph
            uid={`${uid}-aim`}
            curve={aimCurve}
            palette={aimIdle || aimState?.targetId ? ARROW_PALETTE.valid : ARROW_PALETTE.invalid}
            lock={aimState?.targetId ? "valid" : aimIdle ? "none" : "invalid"}
          />
        </g>
      ) : null}
      {pinnedArrows.map((entry) => (
        <g
          key={`pinned-${entry.targetId}`}
          data-pinned-target-id={entry.targetId}
          data-pinned-index={entry.index}
        >
          <ArrowGlyph uid={`${uid}-pin-${entry.index}`} curve={entry.curve} palette={ARROW_PALETTE.valid} lock="pinned" />
          <circle cx={entry.end.x} cy={entry.end.y} r={10} fill="rgba(6,6,7,0.96)" stroke="rgba(240,212,138,0.9)" strokeWidth={1.5} />
          <text x={entry.end.x} y={entry.end.y + 3.6} textAnchor="middle" fontSize="11" fontWeight="800" fill="#f0d48a">
            {entry.index + 1}
          </text>
        </g>
      ))}
      {arrows.map((arrow, index) => {
        const palette: ArrowPalette = arrow.playerColorKey
          ? paletteFromSolid(playerColorFor(Number(arrow.playerColorKey.slice(1)) - 1).solid)
          : arrow.owner === "self"
            ? ARROW_PALETTE.valid
            : ARROW_PALETTE.opponent;
        return (
          <g key={arrow.key ?? `${arrow.playerId}-${index}-${arrow.path}`} data-target-arrow-player-id={arrow.playerId} data-player-color={arrow.playerColorKey}>
            <ArrowGlyph uid={`${uid}-a${index}`} curve={arrow} palette={palette} lock="none" />
          </g>
        );
      })}
    </svg>
  );
}

export interface ArrowPalette {
  /** Shaft gradient: dim at the source -> bright at the head. */
  from: string;
  mid: string;
  to: string;
  /** Energy flow / sheen colour. */
  flow: string;
  glow: string;
}

/** Black/gold theme: valid = warm gold, invalid = ember red, opponent = muted ember-gold. */
export const ARROW_PALETTE = {
  valid: { from: "#6e5a2e", mid: "#c8aa6e", to: "#f6dc9a", flow: "#fff4cf", glow: "rgba(240,212,138,0.5)" },
  invalid: { from: "#5a1d1d", mid: "#c24a4a", to: "#ff8a80", flow: "#ffd9d4", glow: "rgba(255,110,110,0.45)" },
  opponent: { from: "#5c3a22", mid: "#c98a56", to: "#f2c08a", flow: "#ffe6cc", glow: "rgba(226,160,100,0.45)" },
} satisfies Record<string, ArrowPalette>;

/** Per-player arrows keep their identity colour: dim -> solid -> lightened. */
export function paletteFromSolid(solid: string): ArrowPalette {
  return {
    from: `color-mix(in srgb, ${solid} 45%, #0a0a0b)`,
    mid: solid,
    to: `color-mix(in srgb, ${solid} 60%, #ffffff)`,
    flow: `color-mix(in srgb, ${solid} 25%, #ffffff)`,
    glow: `color-mix(in srgb, ${solid} 55%, transparent)`,
  };
}

type LockState = "none" | "valid" | "invalid" | "pinned";

interface GlyphCurve {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  ctrlX: number;
  ctrlY: number;
}

/** One arrow: outline, gradient shaft + head, flowing energy, source dot and lock-on/X marker. */
export function ArrowGlyph({
  uid,
  curve: c,
  palette,
  lock,
}: {
  uid: string;
  curve: GlyphCurve;
  palette: ArrowPalette;
  lock: LockState;
}) {
  const g = buildArrowGeometry(
    { x: c.startX, y: c.startY },
    { x: c.ctrlX, y: c.ctrlY },
    { x: c.endX, y: c.endY },
  );
  const gradId = `${uid}-grad`;
  return (
    <g className="rb-arrow" data-arrow-lock={lock}>
      <defs>
        <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1={c.startX} y1={c.startY} x2={c.endX} y2={c.endY}>
          <stop offset="0" stopColor={palette.from} />
          <stop offset="0.55" stopColor={palette.mid} />
          <stop offset="1" stopColor={palette.to} />
        </linearGradient>
      </defs>
      {/* soft glow, then dark outline so the arrow reads on any playmat */}
      <path d={g.body} fill={palette.glow} stroke={palette.glow} strokeWidth={9} strokeLinejoin="round" opacity={0.55} />
      <path d={g.head} fill={palette.glow} stroke={palette.glow} strokeWidth={9} strokeLinejoin="round" opacity={0.55} />
      <path d={g.body} fill="rgba(0,0,0,0.88)" stroke="rgba(0,0,0,0.88)" strokeWidth={4} strokeLinejoin="round" />
      <path d={g.head} fill="rgba(0,0,0,0.88)" stroke="rgba(0,0,0,0.88)" strokeWidth={4} strokeLinejoin="round" />
      <path data-arrow-body="true" d={g.body} fill={`url(#${gradId})`} />
      <path data-arrow-head="true" d={g.head} fill={`url(#${gradId})`} stroke={palette.to} strokeWidth={1} strokeLinejoin="round" />
      {/* centre sheen + animated energy flowing source -> target */}
      <path d={g.center} fill="none" stroke={palette.flow} strokeOpacity={0.35} strokeWidth={1.2} strokeLinecap="round" />
      <path
        className="rb-arrow-flow"
        d={g.center}
        fill="none"
        stroke={palette.flow}
        strokeOpacity={0.9}
        strokeWidth={Math.max(2, g.widthEnd * 0.28)}
        strokeLinecap="round"
        strokeDasharray="2 22"
      />
      <path
        className="rb-arrow-flow rb-arrow-flow-slow"
        d={g.center}
        fill="none"
        stroke={palette.flow}
        strokeOpacity={0.5}
        strokeWidth={Math.max(3, g.widthEnd * 0.5)}
        strokeLinecap="round"
        strokeDasharray="14 58"
      />
      <circle cx={c.startX} cy={c.startY} r={5.5} fill="rgba(0,0,0,0.88)" />
      <circle cx={c.startX} cy={c.startY} r={3.6} fill={palette.mid} stroke={palette.to} strokeWidth={1} />
      {lock === "valid" || lock === "pinned" ? (
        <g transform={`translate(${c.endX} ${c.endY})`} data-arrow-lockon="true">
          <g className="rb-arrow-lock">
            <circle r={30} fill="none" stroke="rgba(0,0,0,0.8)" strokeWidth={4.5} />
            <circle r={30} fill="none" stroke={palette.to} strokeWidth={2} strokeDasharray="10 7" />
            <circle r={22} fill="none" stroke={palette.mid} strokeOpacity={0.55} strokeWidth={1} />
          </g>
        </g>
      ) : null}
      {lock === "invalid" ? (
        <g transform={`translate(${c.endX + g.dir.x * 22} ${c.endY + g.dir.y * 22})`} data-arrow-invalid-x="true">
          <g className="rb-arrow-shake">
            <circle r={11} fill="rgba(0,0,0,0.85)" stroke={palette.mid} strokeWidth={1.5} />
            <path d="M -4.5 -4.5 L 4.5 4.5 M 4.5 -4.5 L -4.5 4.5" stroke={palette.to} strokeWidth={2.4} strokeLinecap="round" />
          </g>
        </g>
      ) : null}
    </g>
  );
}
