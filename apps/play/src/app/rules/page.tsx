import type { Metadata } from "next";

import { allExamples, allRules } from "@rift/rules/reference/full";

import { RulesPageContent } from "./RulesPageContent";

export const metadata: Metadata = {
  title: "Riftbound Core Rules — Rift Atlas",
  description:
    "Searchable reference copy of the Riftbound Core Rules (updated 2026-10-09), with one anchor per rule number for in-game citations.",
};

/** `/rules` — the in-app Core Rules reference linked from every `RuleRef`. */
export default function RulesPage() {
  return <RulesPageContent rules={allRules()} examples={allExamples()} />;
}
