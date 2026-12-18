/**
 * Guard: no bare Core Rules number may appear in user-facing text.
 *
 * 1. Every string in the i18n catalogs (en/fr/ko/zh-CN, UI + sentences) may not contain a raw
 *    dotted rule id (`811.1.b`) or a prose `rule 312` — citations must be `[[rule:id]]` tokens or
 *    data fields rendered by `RuleRef`.
 * 2. The strict explanation helpers must keep the id in `rule` data (structured) and, in their
 *    plain-text form, render the short excerpt + `(rule <id>)` instead of only the number.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { lookupRuleReference } from "@rift/rules/reference";

import { createTranslator } from "./translator";
import {
  rulesReasonParts,
  rulesReasonText,
  rulesRejectionParts,
  rulesRejectionText,
} from "./rules-text";

const DATA = path.resolve(__dirname, "../data");
const DOTTED_RULE_ID = /\b\d{3}(?:\.\d+){1,3}(?:\.[a-z])?\b/iu;
const PROSE_RULE_NUMBER = /\brule\s+\d{3}(?:\.\d+){0,3}(?:\.[a-z])?\b/iu;
const RULE_TOKEN = /\[\[rule:[^\]]+\]\]/gu;

function strings(node: unknown, at: string, out: Array<[string, string]>): void {
  if (typeof node === "string") {
    out.push([at, node]);
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((entry, index) => strings(entry, `${at}[${index}]`, out));
    return;
  }
  if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      strings(value, at ? `${at}.${key}` : key, out);
    }
  }
}

describe("no bare rule numbers in user-facing strings", () => {
  const files = fs.readdirSync(DATA).filter((file) => /^i18n-.*\.json$/u.test(file));

  it.each(files)("%s only cites rules through references", (file) => {
    const catalog = JSON.parse(fs.readFileSync(path.join(DATA, file), "utf8")) as unknown;
    const values: Array<[string, string]> = [];
    strings(catalog, "", values);
    const bare = values
      .map(([at, value]) => [at, value.replace(RULE_TOKEN, "")] as const)
      .filter(([, value]) => DOTTED_RULE_ID.test(value) || PROSE_RULE_NUMBER.test(value))
      .map(([at, value]) => `${file}:${at} → ${value}`);
    expect(bare).toEqual([]);
  });

  it("keeps the rule id as data in structured explanations", () => {
    const en = createTranslator("en");
    for (const rule of ["312", "811.1.b", "467.2.c.3", "444.2"]) {
      const parts = rulesReasonParts(en, "not_your_priority", rule);
      expect(parts).toEqual({ text: "You don't have priority.", rule });
      expect(parts.text).not.toMatch(/\d{3}/u);

      const rejection = rulesRejectionParts(en, {
        code: "invalid_choice",
        rule,
        detail: "sand_1 cannot do that",
      });
      expect(rejection.rule).toBe(rule);
      expect(rejection.text).not.toMatch(DOTTED_RULE_ID);
    }
  });

  it("plain-text explanations carry the short excerpt, not just the number", () => {
    const en = createTranslator("en");
    for (const rule of ["312", "811.1.b", "467.2.c.3", "444.2"]) {
      const excerpt = lookupRuleReference(rule)?.excerpt;
      expect(excerpt, rule).toBeTruthy();
      const text = rulesReasonText(en, "not_your_priority", rule);
      expect(text).toContain(excerpt!);
      // Removing the one allowed, wrapped form must leave no rule id behind.
      expect(text.replace(`(rule ${rule})`, "")).not.toContain(rule);
    }
    const withDetail = rulesRejectionText(en, {
      code: "invalid_choice",
      rule: "467.2.c.3",
      detail: "sand_1 must be assigned lethal damage (3) before any excess",
    });
    expect(withDetail).toContain("Units must have lethal damage assigned to them in full");
    expect(withDetail).toContain("(rule 467.2.c.3)");
  });
});
