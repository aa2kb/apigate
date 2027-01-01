/**
 * Path grouping engine (docs/path-groups.md). Pure functions, no I/O.
 *
 * Raw request paths such as `/task/8841/dessert` become one route such as `/task/{id}/dessert`.
 * Order of precedence: explicit rules (oldest first) → learned positions → format rules.
 */

export const ANY = "ANY";
export const METHOD_CHOICES = [
  "ANY",
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
] as const;
export type RuleMethod = (typeof METHOD_CHOICES)[number];
export type RuleKind = "pattern" | "regex";

export const MAX_PATTERN_LENGTH = 200;
export const MAX_SEGMENTS = 12;
export const MAX_RULES_PER_TEAM = 50;
export const MAX_NAME_LENGTH = 60;
/** Distinct values a position needs before the gateway learns it as a parameter. */
export const LEARN_MIN_DISTINCT = 20;
/** How far back "regroup" reaches; the existing analytics retention still applies. */
export const REGROUP_DAYS = 7;

export type RuleDef = { method: RuleMethod; kind: RuleKind; pattern: string };
export type GroupRule = RuleDef & { id: string; name: string; appliesFrom: number };
export type Source = "Auto" | "Direct";

/** Fixed words that are never treated as IDs, so `search` stays apart from `8841`. */
const ROUTE_WORDS: ReadonlySet<string> = new Set(
  (
    "me self current latest recent popular trending featured new top all any none search find query preview export import " +
    "download upload health healthz ready status ping version metrics stats summary overview list count total public private " +
    "login logout signin signup register auth token refresh callback webhook webhooks settings profile account admin " +
    "create update delete edit view show index home about help docs api v1 v2 v3 users user orders order items item " +
    "products product events event reports report daily weekly monthly yearly today yesterday"
  ).split(" "),
);

export const isRouteWord = (segment: string) => ROUTE_WORDS.has(segment.toLowerCase());

export const segmentsOf = (path: string): string[] =>
  path === "/" ? [] : path.slice(1).split("/");
export const validPath = (path: string) =>
  /^\/(?:[^\s/?#]+(?:\/[^\s/?#]+)*)?$/.test(path) && path.length <= 256;

/** Format-based variable for one segment: `id`, `date` or null for a fixed word. */
export function shapeOf(segment: string): "id" | "date" | null {
  if (isRouteWord(segment)) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(segment)) return "date";
  if (/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(segment)) return "id";
  if (
    /^\d+$|^[a-f0-9]{16,}$|^[a-z]{2,8}_[\da-z]{5,}$|^(?=.*\d)(?=.*[a-z])[\da-z]{6,}$/i.test(segment)
  ) {
    return "id";
  }
  return null;
}

const shapeSegments = (path: string) =>
  segmentsOf(path).map((s) => {
    const shape = shapeOf(s);
    return { raw: s, shaped: shape ? `{${shape}}` : s, isShape: shape !== null };
  });

/** Positions the gateway learned from traffic: keys built by `learnKey`. */
export type Learned = ReadonlySet<string>;
const learnKey = (shaped: string[], i: number) =>
  `${shaped.length}|${i}|${shaped.map((s, j) => (j === i ? "*" : s)).join("/")}`;

/** Finds positions that take many different non-ID values under the same route, such as `/users/{name}/orders`. */
export function learnPositions(paths: Iterable<string>, minDistinct = LEARN_MIN_DISTINCT): Learned {
  const seen = new Map<string, Set<string>>();
  for (const path of paths) {
    const segs = shapeSegments(path);
    if (segs.length === 0 || segs.length > MAX_SEGMENTS) continue;
    const shaped = segs.map((s) => s.shaped);
    segs.forEach((s, i) => {
      if (s.isShape || isRouteWord(s.raw)) return;
      const key = learnKey(shaped, i);
      let values = seen.get(key);
      if (!values) seen.set(key, (values = new Set()));
      if (values.size < minDistinct) values.add(s.raw);
    });
  }
  const learned = new Set<string>();
  for (const [key, values] of seen) if (values.size >= minDistinct) learned.add(key);
  return learned;
}

/** Route for a path without explicit rules. */
export function autoTemplate(
  path: string,
  learned: Learned = new Set(),
): { template: string; source: Source } {
  if (path === "/") return { template: "/", source: "Direct" };
  const segs = shapeSegments(path);
  if (segs.length > MAX_SEGMENTS) return { template: path, source: "Direct" };
  const shaped = segs.map((s) => s.shaped);
  const out = segs.map((s, i) => {
    if (s.isShape || isRouteWord(s.raw)) return s.shaped;
    return learned.has(learnKey(shaped, i)) ? "{param}" : s.shaped;
  });
  const template = `/${out.join("/")}`;
  return { template, source: template === path ? "Direct" : "Auto" };
}

// ---- Rules ----------------------------------------------------------------------------------------

export type Compiled =
  | { ok: true; test: (path: string) => boolean; label: string }
  | { ok: false; error: string };

const NAME_PART = /^\{[A-Za-z][A-Za-z0-9_]{0,31}\}$/;
const LITERAL = /^[A-Za-z0-9_.~:@%-]{1,64}$/;
const BOUNDED_CLASS = /^\[(?:0-9|a-z|A-Z|_|\\-)+\]\{([1-9]\d?)(?:,([1-9]\d?))?\}$/;

/** Validates a rule and returns a matcher. Only bounded, linear-time shapes are accepted, so a rule can never be slow. */
export function compileRule(def: Pick<RuleDef, "kind" | "pattern">): Compiled {
  const pattern = def.pattern.trim();
  if (!pattern) return { ok: false, error: "Enter a path pattern." };
  if (pattern.length > MAX_PATTERN_LENGTH) {
    return { ok: false, error: `Use at most ${MAX_PATTERN_LENGTH} characters.` };
  }
  if (def.kind === "regex") return compileRegex(pattern);
  if (!validPath(pattern) || pattern === "/") {
    return { ok: false, error: "Start with / and enter a valid path pattern." };
  }
  const parts = segmentsOf(pattern);
  if (parts.length > MAX_SEGMENTS) {
    return { ok: false, error: `Use at most ${MAX_SEGMENTS} segments.` };
  }
  const tests: ((value: string) => boolean)[] = [];
  let variables = 0;
  for (const part of parts) {
    if (part === "*" || NAME_PART.test(part)) {
      variables += 1;
      tests.push(() => true);
    } else if (/[{}*]/.test(part)) {
      return { ok: false, error: "Use a whole segment such as {id} or *." };
    } else if (LITERAL.test(part)) {
      tests.push((value) => value === part);
    } else {
      return {
        ok: false,
        error: `“${part.slice(0, 20)}” has characters a path pattern cannot use.`,
      };
    }
  }
  if (!variables) return { ok: false, error: "Add at least one {name} or * segment." };
  return { ok: true, label: pattern, test: (path) => matchSegments(path, tests) };
}

function matchSegments(path: string, tests: ((value: string) => boolean)[]) {
  const values = segmentsOf(path);
  return values.length === tests.length && values.every((value, i) => tests[i]?.(value));
}

function compileRegex(pattern: string): Compiled {
  if (!pattern.startsWith("^/") || !pattern.endsWith("$")) {
    return { ok: false, error: "Anchor the regex with ^/ and $. Use a simple, bounded pattern." };
  }
  const parts = segmentsOf(pattern.slice(1, -1));
  if (parts.length === 0 || parts.length > MAX_SEGMENTS) {
    return { ok: false, error: `Use between 1 and ${MAX_SEGMENTS} segments.` };
  }
  const tests: ((value: string) => boolean)[] = [];
  for (const part of parts) {
    if (LITERAL.test(part)) {
      tests.push((value) => value === part);
      continue;
    }
    const m = BOUNDED_CLASS.exec(part);
    if (!m || (m[2] && Number(m[2]) < Number(m[1]))) {
      return {
        ok: false,
        error: "This pattern is too complex. Use a bounded class such as [0-9]{1,8} per segment.",
      };
    }
    const re = new RegExp(`^${part}$`);
    tests.push((value) => re.test(value));
  }
  return { ok: true, label: pattern, test: (path) => matchSegments(path, tests) };
}

export function validateName(name: string): string | null {
  const n = name.trim();
  if (!n) return "Give the group a name.";
  if (n.length > MAX_NAME_LENGTH) return `Use at most ${MAX_NAME_LENGTH} characters.`;
  // oxlint-disable-next-line no-control-regex -- this check exists to find control characters in a name
  if (/[\u0000-\u001F\u007F]/.test(n)) return "The name cannot contain control characters.";
  return null;
}

type Resolver = {
  rules: { rule: GroupRule; test: (path: string) => boolean }[];
  learned: Learned;
};

/** Compiles stored rules, oldest first. Rules that no longer compile are skipped. */
export function buildResolver(rules: GroupRule[], learned: Learned = new Set()): Resolver {
  const compiled: Resolver["rules"] = [];
  for (const rule of rules) {
    const c = compileRule(rule);
    if (c.ok) compiled.push({ rule, test: c.test });
  }
  return { rules: compiled, learned };
}

export type Resolution = { template: string; source: Source; name?: string; ruleId?: string };

/** Explicit rules first, then learned positions, then formats. `at` is a time in ms; rules saved without regroup only apply from their start. */
export function resolvePath(
  resolver: Resolver,
  method: string,
  path: string,
  at?: number,
): Resolution {
  for (const { rule, test } of resolver.rules) {
    if (at !== undefined && rule.appliesFrom > at) continue;
    if ((rule.method === ANY || rule.method === method) && test(path)) {
      return { template: rule.pattern, source: "Direct", name: rule.name, ruleId: rule.id };
    }
  }
  return autoTemplate(path, resolver.learned);
}

// ---- Preview --------------------------------------------------------------------------------------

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
  numericHint: { kind: "regex"; pattern: string } | null;
};

const SHOWN = 5;

/** What a rule would do to traffic seen so far. `existing` are the rules already saved. */
export function previewRule(
  def: RuleDef,
  rows: RawRow[],
  existing: GroupRule[],
  learned: Learned = new Set(),
): Preview {
  const compiled = compileRule(def);
  if (!compiled.ok) throw new Error(compiled.error);
  const resolver = buildResolver(existing, learned);
  const scoped = rows.filter((r) => def.method === ANY || r.method === def.method);
  const matched = scoped.filter((r) => compiled.test(r.path));
  const matchedPaths = new Map<string, number>();
  for (const r of matched) matchedPaths.set(r.path, (matchedPaths.get(r.path) ?? 0) + r.requests);
  const prefix = segmentsOf(def.kind === "regex" ? def.pattern.replace(/^\^/, "") : def.pattern)[0];
  const nearby = new Map<string, number>();
  for (const r of scoped) {
    if (compiled.test(r.path) || segmentsOf(r.path)[0] !== prefix) continue;
    nearby.set(r.path, (nearby.get(r.path) ?? 0) + r.requests);
  }
  const overlaps = new Map<string, Overlap>();
  for (const r of matched) {
    const res = resolvePath(resolver, r.method, r.path);
    const isOverlap = res.source === "Auto" || res.name;
    if (isOverlap) {
      overlaps.set(`${res.source}|${res.name ?? res.template}`, {
        source: res.source,
        label: res.name ?? res.template,
      });
    }
  }
  const top = (m: Map<string, number>) =>
    [...m]
      .sort((a, b) => b[1] - a[1])
      .slice(0, SHOWN)
      .map(([p]) => p);
  return {
    requests: matched.reduce((n, r) => n + r.requests, 0),
    paths: matchedPaths.size,
    unmatched: nearby.size,
    matches: top(matchedPaths),
    nonMatches: top(nearby),
    overlaps: [...overlaps.values()].slice(0, SHOWN),
    numericHint: def.kind === "pattern" ? numericHint(def.pattern, [...matchedPaths.keys()]) : null,
  };
}

/** Suggests `[0-9]{1,N}` for variable positions when the matched values mix numbers with words. */
function numericHint(pattern: string, matchedPaths: string[]): Preview["numericHint"] {
  const parts = segmentsOf(pattern);
  const out: string[] = [];
  let hinted = false;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i] ?? "";
    if (part !== "*" && !NAME_PART.test(part)) {
      out.push(part);
      continue;
    }
    const values = new Set(matchedPaths.map((p) => segmentsOf(p)[i] ?? ""));
    const words = [...values].filter(isRouteWord);
    const rest = [...values].filter((v) => !isRouteWord(v));
    if (words.length === 0 || rest.length === 0 || !rest.every((v) => /^\d{1,99}$/.test(v))) {
      return null;
    }
    const longest = Math.max(...rest.map((v) => v.length));
    out.push(`[0-9]{1,${Math.min(99, Math.max(longest, 1))}}`);
    hinted = true;
  }
  if (!hinted) return null;
  const regex = `^/${out.join("/")}$`;
  return compileRule({ kind: "regex", pattern: regex }).ok
    ? { kind: "regex", pattern: regex }
    : null;
}

// ---- Drafts from samples -----------------------------------------------------------------------------

export type SampleSegment = { text: string; variable: boolean };

/** 3–5 different example paths with the same shape → fixed and variable segments. */
export function inferFromSamples(
  samples: string[],
): { ok: true; segments: SampleSegment[]; pattern: string } | { ok: false; error: string } {
  const paths = [...new Set(samples.map((s) => s.trim()).filter(Boolean))];
  const tokens = paths.map(segmentsOf);
  if (
    paths.length < 3 ||
    paths.length > 5 ||
    !paths.every(validPath) ||
    tokens.some((t) => t.length !== tokens[0]?.length)
  ) {
    return { ok: false, error: "Use 3 to 5 different paths with the same number of segments." };
  }
  const segments = (tokens[0] ?? []).map((text, i) => ({
    text,
    variable: tokens.some((t) => t[i] !== text),
  }));
  if (!segments.some((s) => s.variable)) {
    return {
      ok: false,
      error: "The paths are identical. Use different values for the part that changes.",
    };
  }
  return { ok: true, segments, pattern: patternFromSegments(segments) };
}

/** `{id}` for the first variable segment, then `{segmentN}`. */
export function patternFromSegments(segments: SampleSegment[]): string {
  let first = true;
  return `/${segments
    .map((s, i) => {
      if (!s.variable) return s.text;
      const name = first ? "id" : `segment${i + 1}`;
      first = false;
      return `{${name}}`;
    })
    .join("/")}`;
}
