/**
 * build-rule-index.mjs — generate the compact `corpus/rule-index.json` lookup used by the
 * in-game rule references (`@rift/rules/reference`).
 *
 * The full corpus is ~628 KB; the reference index keeps only the section title and a short
 * excerpt per rule so a client component can render "rule 811.1.b" without downloading the
 * whole document. Run from `packages/rules`:
 *
 *   node scripts/build-rule-index.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CORPUS_DIR = path.join(PKG_DIR, "corpus");
const RULES_JSON = path.join(CORPUS_DIR, "rules.json");
const INDEX_JSON = path.join(CORPUS_DIR, "rule-index.json");

const EXCERPT_MAX = 140;

/** Cut at a sentence boundary when one ends near the start, otherwise at a word boundary. */
export function ruleExcerpt(text, max = EXCERPT_MAX) {
  let value = String(text ?? "")
    .replace(/\s+/gu, " ")
    .trim()
    // Numbered/bulleted list markers are noise in a one-line excerpt.
    .replace(/^(?:\*|-|\d+\.)\s+/u, "");
  // A "See rule …" cross-reference (and anything after it) adds nothing to a short excerpt.
  value = value.split(/\s+See rules?\s+/iu)[0]?.trim() ?? "";
  if (value.length <= max) return value.replace(/\.$/u, "");
  const sentence = /^(.{24,139}?[.!?])(?:\s|$)/u.exec(value);
  if (sentence?.[1]) return sentence[1].replace(/\.$/u, "");
  const cut = value.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  const bounded = lastSpace > 48 ? cut.slice(0, lastSpace) : cut;
  return `${bounded.replace(/[\s,;:—-]+$/u, "")}…`;
}

const rules = JSON.parse(readFileSync(RULES_JSON, "utf8"));
const index = {};
for (const rule of rules) {
  index[rule.id] = {
    s: rule.heading,
    e: ruleExcerpt(rule.text),
  };
}

writeFileSync(INDEX_JSON, `${JSON.stringify(index)}\n`);
console.log(`wrote ${path.relative(PKG_DIR, INDEX_JSON)} (${rules.length} rules)`);
