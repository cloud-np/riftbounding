/**
 * Strict-rules strings (R2-int): rejection reasons (§5), prompt titles (411.2) and the strict UI.
 *
 * English lives in `data/i18n-en.json` under `ui.rules`:
 *
 *   rules.reason.<ReasonCode>          one sentence per rejection code (+ `unknown` fallback)
 *   rules.promptReason.<reason>        one label per `Prompt.data.reason` (dotted reasons nest)
 *   rules.promptKind.<PromptKind>      one label per prompt kind
 *   rules.prompt.<promptKey>           the `Prompt.promptKey` values the engine emits
 *   rules.ui.<label>                   buttons/labels of the strict board UI
 *
 * Rule numbers are data, never prose: structured surfaces render `RuleRef` (excerpt + link +
 * tooltip) and plain-text-only surfaces (native `title`/aria labels) use
 * `rulesReasonText()`'s "short excerpt (rule 811.1.b)" form.
 *
 * fr/ko/zh-CN have no entries yet; `createTranslator` falls back to English for missing keys,
 * exactly like every other untranslated key.
 */

import { lookupRuleReference } from "@rift/rules/reference";

import type { MessageParams, Translator } from "./translator";

/** Minimal prompt shape needed for a title (a redacted prompt shell is enough). */
export interface PromptTitleInput {
  kind: string;
  promptKey?: string;
  data?: {
    reason?: unknown;
    /** Interpolation values for a parameterized `promptKey` (e.g. the optional cost prompt). */
    params?: MessageParams;
  } | null;
}

/** A reason sentence with its rule id kept as data (for inline `RuleRef` rendering). */
export interface RulesReasonParts {
  text: string;
  rule?: string;
}

/** A rejection sentence (reason + engine detail) with its rule id kept as data. */
export type RulesRejectionParts = RulesReasonParts;

/** Plain-text form of one rule reference: `"short excerpt (rule 811.1.b)"`. */
export function ruleReferencePlainText(t: Translator, rule: string): string {
  const reference = lookupRuleReference(rule);
  if (!reference) {
    return (
      t("rules.ui.reasonWithRule", { reason: "", rule })?.replace(/^\s+/u, "") || `(rule ${rule})`
    );
  }
  return (
    t("rules.ui.rulePlain", { excerpt: reference.excerpt, rule }) ??
    `${reference.excerpt} (rule ${rule})`
  );
}

/** §5: the reason sentence, with the rule kept separate so a caller can render a `RuleRef`. */
export function rulesReasonParts(
  t: Translator,
  code: string,
  rule?: string | null,
): RulesReasonParts {
  const reason = t(`rules.reason.${code}`) ?? t("rules.reason.unknown") ?? code;
  return rule ? { text: reason, rule } : { text: reason };
}

/**
 * §5 plain-text rejection reason (native titles / aria labels): the sentence plus the rule's
 * short excerpt and number, e.g. "You don't have priority. At any given time, up to one player
 * has Priority (rule 312)".
 */
export function rulesReasonText(t: Translator, code: string, rule?: string | null): string {
  const parts = rulesReasonParts(t, code, rule);
  if (!parts.rule) return parts.text;
  return `${parts.text} ${ruleReferencePlainText(t, parts.rule)}`;
}

/**
 * Turns an engine rejection `detail` (written for logs: ids, lower-case) into a sentence a player can
 * read: ids become names through `nameOf`, the first letter is capitalised, a full stop is added.
 */
export function plainRuleDetail(
  detail: string,
  nameOf?: (token: string) => string | undefined,
): string {
  let text = detail.trim();
  if (!text) return "";
  if (nameOf) {
    text = text.replace(/[^\s(),.;:]+/g, (token) => nameOf(token) ?? token);
  }
  text = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** §5 rejection parts: reason + plain-language detail, with the rule kept as data. */
export function rulesRejectionParts(
  t: Translator,
  rejection: { code: string; rule?: string | null; detail?: string | null },
  nameOf?: (token: string) => string | undefined,
): RulesRejectionParts {
  const parts = rulesReasonParts(t, rejection.code, rejection.rule);
  const detail = rejection.detail ? plainRuleDetail(rejection.detail, nameOf) : "";
  return detail ? { ...parts, text: `${parts.text} ${detail}` } : parts;
}

/**
 * §5 plain-text rejection (native titles / aria labels): the reason sentence, the engine's
 * `detail` in plain language, then the rule's short excerpt and number — e.g. "That choice isn't
 * allowed. Sand Soldier must be assigned lethal damage (3) before any excess. Units must have
 * lethal damage assigned to them in full before damage is assigned to a different Unit
 * (rule 467.2.c.3)".
 */
export function rulesRejectionText(
  t: Translator,
  rejection: { code: string; rule?: string | null; detail?: string | null },
  nameOf?: (token: string) => string | undefined,
): string {
  const parts = rulesRejectionParts(t, rejection, nameOf);
  if (!parts.rule) return parts.text;
  return `${parts.text} ${ruleReferencePlainText(t, parts.rule)}`;
}

/** 411.2: the label for a `Prompt.data.reason`, or null for an unknown/absent reason. */
export function promptReasonText(t: Translator, reason: unknown): string | null {
  if (typeof reason !== "string" || reason.length === 0) return null;
  return t(`rules.promptReason.${reason}`);
}

/**
 * Title of a pending prompt: its `promptKey` when it names a catalog key, else the reason label,
 * else the kind label. A `promptKey` that is not a key (a card script's own English label) is
 * shown verbatim.
 */
export function promptTitle(t: Translator, prompt: PromptTitleInput): string {
  const key = prompt.promptKey;
  if (key) {
    const translated = key.startsWith("rules.") ? t(key, prompt.data?.params) : null;
    if (translated) return translated;
    if (!key.startsWith("rules.")) return key;
  }
  return (
    promptReasonText(t, prompt.data?.reason) ?? t(`rules.promptKind.${prompt.kind}`) ?? prompt.kind
  );
}
