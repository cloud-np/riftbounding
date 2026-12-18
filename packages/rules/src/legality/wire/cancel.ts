/** `rules_cancel` payload shape — the prompt id names an unpaid pending play/activation. */
import type { RulesFailure } from "../../types";
import { fail } from "../../types";
import type { WireValidator } from "./shared";

export const validateCancelIntent: WireValidator = (value): RulesFailure | null => {
  if (typeof value.promptId !== "string" || value.promptId.length === 0) {
    return fail("illegal_action", "411.2", "promptId must be a non-empty string");
  }
  return null;
};
