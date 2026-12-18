/**
 * `@rift/rules/reference` — compact, client-safe Core Rules lookup.
 *
 * Only the generated `corpus/rule-index.json` (id → section title + short excerpt) is loaded
 * eagerly. The full rule text lives in `./full` and is dynamically imported by the React
 * `RuleRef` component when a tooltip opens, so gameplay bundles never include the 628 KB corpus.
 *
 * Data source: Riftbound Core Rules, last updated 2026-10-09 (effective 2026-10-16).
 */
import ruleIndex from "../../corpus/rule-index.json" with { type: "json" };

export interface RuleReference {
  /** Canonical Core Rules id, e.g. `"811.1.b"`. */
  id: string;
  /** Nearest top-level section title, e.g. `"Hidden"`. */
  section: string;
  /** One-sentence (≤140 character) excerpt of the rule text. */
  excerpt: string;
}

type CompactRule = { s: string; e: string };

const RULES = ruleIndex as Record<string, CompactRule>;

/** Core Rules edition the committed corpus was built from. */
export const CORE_RULES_UPDATED = "2026-10-09";
export const CORE_RULES_EFFECTIVE = "2026-10-16";
export const CORE_RULES_HUB_URL = "https://playriftbound.com/en-us/rules-hub";

/** In-app Core Rules page with one anchor per rule id. */
export const RULES_PAGE_PATH = "/rules";

/** Anchor URL for a rule id (`/rules#811.1.b`). */
export function ruleHref(ruleId: string): string {
  return `${RULES_PAGE_PATH}#${encodeURIComponent(ruleId)}`;
}

/** Look up a rule's section title and short excerpt; null for an id not in the corpus. */
export function lookupRuleReference(ruleId: string | null | undefined): RuleReference | null {
  if (!ruleId) return null;
  const compact = RULES[ruleId];
  if (!compact) return null;
  return { id: ruleId, section: compact.s, excerpt: compact.e };
}

/** The short excerpt, or null for an unknown id. */
export function ruleExcerpt(ruleId: string | null | undefined): string | null {
  return lookupRuleReference(ruleId)?.excerpt ?? null;
}

/** The parent section title, or null for an unknown id. */
export function ruleSectionTitle(ruleId: string | null | undefined): string | null {
  return lookupRuleReference(ruleId)?.section ?? null;
}

/**
 * Plain-text form for native `title`/aria labels: `"It is functionally short for … (rule 811.1.b)"`.
 * Unknown ids keep the number so the reader still sees what was cited.
 */
export function rulePlainText(ruleId: string | null | undefined): string {
  if (!ruleId) return "";
  const reference = lookupRuleReference(ruleId);
  return reference ? `${reference.excerpt} (rule ${reference.id})` : `Rule ${ruleId}`;
}

/** True when the id exists in the committed corpus. */
export function hasRule(ruleId: string | null | undefined): boolean {
  return lookupRuleReference(ruleId) !== null;
}
