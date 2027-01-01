import { buildResolver } from "./build-resolver";
import type { Resolver } from "./build-resolver";
import { compileRule } from "./compile-rule";
import type { Learned } from "./learn-key";
import { ANY } from "./model";
import type { GroupRule, RuleDef, Source } from "./model";
import { numericHint } from "./numeric-hint";
import type { NumericHint } from "./numeric-hint";
import { resolvePath } from "./resolve-path";
import { segmentsOf } from "./segments-of";

export type RawRow = { method: string; path: string; requests: number };
export type Overlap = { source: Source; label: string };
export type Preview = {
  requests: number;
  paths: number;
  unmatched: number;
  matches: string[];
  nonMatches: string[];
  overlaps: Overlap[];
  /** A stricter rule that keeps words such as `search` out of an ID position, when that would help. */
  numericHint: NumericHint | null;
};
/** How traffic is grouped today: the rules already saved, and the positions learned from it. */
export type Grouping = { existing: GroupRule[]; learned?: Learned };

const SHOWN = 5;

/** Requests per path, in the order the paths were first seen. */
function requestsByPath(rows: RawRow[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.path, (totals.get(row.path) ?? 0) + row.requests);
  return totals;
}

function busiestPaths(totals: Map<string, number>): string[] {
  return [...totals]
    .toSorted(([, a], [, b]) => b - a)
    .slice(0, SHOWN)
    .map(([path]) => path);
}

/** The groups that already collect these calls, each once. */
function findOverlaps(matched: RawRow[], resolver: Resolver): Overlap[] {
  const overlaps = new Map<string, Overlap>();
  for (const { method, path } of matched) {
    const { source, name, template } = resolvePath(resolver, { method, path });
    if (source !== "Auto" && !name) continue;
    const label = name ?? template;
    overlaps.set(`${source}|${label}`, { source, label });
  }
  return [...overlaps.values()].slice(0, SHOWN);
}

function firstSegment({ kind, pattern }: RuleDef): string | undefined {
  return segmentsOf(kind === "regex" ? pattern.replace(/^\^/, "") : pattern)[0];
}

/** What a rule would do to traffic seen so far. */
export function previewRule(
  def: RuleDef,
  rows: RawRow[],
  { existing, learned }: Grouping,
): Preview {
  const compiled = compileRule(def);
  if (!compiled.ok) throw new Error(compiled.error);
  const scoped = rows.filter((row) => def.method === ANY || row.method === def.method);
  const matched = scoped.filter((row) => compiled.test(row.path));
  const matchedPaths = requestsByPath(matched);
  const prefix = firstSegment(def);
  const nearby = requestsByPath(
    scoped.filter((row) => !compiled.test(row.path) && segmentsOf(row.path)[0] === prefix),
  );
  return {
    requests: matched.reduce((total, row) => total + row.requests, 0),
    paths: matchedPaths.size,
    unmatched: nearby.size,
    matches: busiestPaths(matchedPaths),
    nonMatches: busiestPaths(nearby),
    overlaps: findOverlaps(matched, buildResolver(existing, learned)),
    numericHint: def.kind === "pattern" ? numericHint(def.pattern, [...matchedPaths.keys()]) : null,
  };
}
