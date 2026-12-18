/**
 * MTG Arena style "sticky" hand: a card dragged out of the own hand only plays once it has been
 * thrown a little upwards from where it was grabbed. Released below that line it springs back
 * into its slot (or reorders the hand).
 */

/** How far (px) the card must travel up from where it was grabbed before a release plays it. */
export const HAND_LIFT_TO_PLAY_PX = 28;

/**
 * Viewport Y above which a released hand card plays. Measured from the grab point, so a hovered
 * (already raised) card needs the same short throw as a resting one. The hand top is accepted for
 * callers that only know it (unmeasurable pickup), but the pickup point wins.
 */
export function handPlayLineY(
  _handTopPx: number | null,
  pickupY: number,
  liftPx: number = HAND_LIFT_TO_PLAY_PX,
): number {
  return pickupY - liftPx;
}

/** True once the pointer is above the play line. `clientY <= 0` is treated as unknown (dragend quirk). */
export function isLiftedToPlay(clientY: number, playLineY: number | null): boolean {
  if (playLineY === null || !Number.isFinite(clientY) || clientY <= 0) return false;
  return clientY < playLineY;
}
