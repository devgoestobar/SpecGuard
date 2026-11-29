// Marks intentional changes listed in the allow list. Allowed changes stay in
// the report, with their reason, but no longer count toward the verdict.

import type { AllowEntry, Report, Severity } from "../model.ts";

export function applyAllowList(report: Report, allow: AllowEntry[]): { report: Report; unused: AllowEntry[] } {
  const used = new Set<AllowEntry>();
  const changes = report.changes.map((c) => {
    const entry = allow.find((a) => a.path === c.path && (!a.rule || a.rule === c.rule));
    if (!entry || c.severity === "info") return c;
    used.add(entry);
    return { ...c, allowed: entry.reason };
  });

  const summary: Record<Severity, number> = { breaking: 0, risky: 0, compatible: 0, info: 0 };
  let allowed = 0;
  for (const c of changes) {
    if (c.allowed) allowed++;
    else summary[c.severity]++;
  }
  const verdict = summary.breaking ? "breaking" : summary.risky ? "risky" : "compatible";
  return {
    report: { ...report, changes, summary, allowed, verdict },
    unused: allow.filter((a) => !used.has(a)),
  };
}

export function parseAllowList(json: unknown, file: string): AllowEntry[] {
  const allow = (json as { allow?: unknown })?.allow;
  if (allow === undefined) return [];
  if (!Array.isArray(allow)) throw new Error(`${file}: "allow" must be a list`);
  return allow.map((a, i) => {
    if (typeof a?.path !== "string" || typeof a?.reason !== "string" || !a.reason.trim()) {
      throw new Error(`${file}: allow[${i}] needs a "path" and a non-empty "reason"`);
    }
    if (a.rule !== undefined && typeof a.rule !== "string") throw new Error(`${file}: allow[${i}].rule must be a string`);
    return { path: a.path, rule: a.rule, reason: a.reason };
  });
}
