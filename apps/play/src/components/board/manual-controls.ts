/**
 * Single gate for manual / sandbox board controls.
 *
 * The play board is driven by the rules engine, so the sandbox tools (token spawns,
 * manual counters, labels, buffs, duplicate/control transfers, manual ready/exhaust,
 * deck surgery and the board action/toggle dock) are hidden from players.
 *
 * Flip this to `true` to restore every manual control for local sandbox work.
 */
export const SHOW_MANUAL_CONTROLS = false;
