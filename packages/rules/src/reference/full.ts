/**
 * `@rift/rules/reference/full` — the complete Core Rules corpus (rules + examples).
 *
 * This module is intentionally separate from `@rift/rules/reference`: the rules page and the
 * `RuleRef` hover tooltip dynamically import it, while gameplay surfaces stay on the compact
 * index. Source: Riftbound Core Rules, last updated 2026-10-09.
 */
import corpus from "../../corpus/rules.json" with { type: "json" };
import examples from "../../corpus/examples.json" with { type: "json" };

export interface CorpusRule {
  id: string;
  parent: string | null;
  depth: number;
  heading: string;
  text: string;
  seeAlso: string[];
  examples: number[];
}

export interface CorpusExample {
  index: number;
  rule: string;
  text: string;
}

const RULES = corpus as CorpusRule[];
const EXAMPLES = examples as CorpusExample[];
const RULES_BY_ID = new Map(RULES.map((rule) => [rule.id, rule]));

/** Every corpus entry, in official document order (section-heading entries included). */
export function allRules(): readonly CorpusRule[] {
  return RULES;
}

/** Every indexed `Example:` passage, in document order. */
export function allExamples(): readonly CorpusExample[] {
  return EXAMPLES;
}

/** One corpus entry, including section-heading entries. */
export function getRule(ruleId: string): CorpusRule | null {
  return RULES_BY_ID.get(ruleId) ?? null;
}

/** Full rule text (not the short excerpt) for the hover tooltip; null for an unknown id. */
export function getRuleText(ruleId: string | null | undefined): string | null {
  if (!ruleId) return null;
  return RULES_BY_ID.get(ruleId)?.text ?? null;
}

/** Examples attached to a rule id. */
export function getRuleExamples(ruleId: string): CorpusExample[] {
  const rule = RULES_BY_ID.get(ruleId);
  if (!rule || rule.examples.length === 0) return [];
  return rule.examples
    .map((index) => EXAMPLES[index])
    .filter((example): example is CorpusExample => example !== undefined);
}
