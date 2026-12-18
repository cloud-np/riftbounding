import { pickAiActionDetailed, type AiDifficulty } from "../src";
import type { SeatPicker } from "./harness";

export function aiPicker(difficulty: AiDifficulty, nodeBudget?: number): SeatPicker {
  return (view, seat, random) => {
    const result = pickAiActionDetailed(view, seat, {
      difficulty,
      random,
      ...(nodeBudget !== undefined ? { nodeBudget } : {}),
    });
    return { intent: result.intent, nodes: result.nodes };
  };
}
