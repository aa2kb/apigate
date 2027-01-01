/**
 * Endpoint customization: header and JSON-body rules for the request sent to the origin and for the response
 * returned to the caller. Pure functions only, so the gateway, the preview API and the tests share one behaviour.
 */

import { parseJson } from "./parse-json";

export type RuleSource = "custom" | "id" | "time";
export type Direction = "request" | "response";

export type HeaderRule = {
  action: "set" | "remove";
  name: string;
  value: string;
  source: RuleSource;
};
export type BodyRule = {
  action: "replace" | "append" | "create";
  path: string;
  value: string;
  source: RuleSource;
};
export type DirectionRules = { headers: HeaderRule[]; body: BodyRule[] };
export type Transform = { request: DirectionRules; response: DirectionRules };

export const MAX_RULES = 50;
export const MAX_HEADER_VALUE = 4096;
export const MAX_BODY_VALUE = 16_384;
export const MAX_TRANSFORM_BYTES = 65_536;
/** JSON bodies bigger than this pass through unchanged. */
export const JSON_BODY_LIMIT = 1024 * 1024;

export const EMPTY_TRANSFORM: Transform = {
  request: { headers: [], body: [] },
  response: { headers: [], body: [] },
};

export function emptyTransform(): Transform {
  return { request: { headers: [], body: [] }, response: { headers: [], body: [] } };
}

export function transformRuleCount(t: Transform): number {
  return (
    t.request.headers.length +
    t.request.body.length +
    t.response.headers.length +
    t.response.body.length
  );
}

/** Reads a stored transform (any JSON text) back into the shape; unknown or broken values become no rules. */
export function parseStoredTransform(text: string | null | undefined): Transform {
  if (!text) return emptyTransform();
  const raw = parseJson(text) as Partial<Transform> | null | undefined;
  return { request: storedSide(raw?.request), response: storedSide(raw?.response) };
}

const storedSide = (d: Partial<DirectionRules> | undefined): DirectionRules => ({
  headers: Array.isArray(d?.headers) ? d.headers : [],
  body: Array.isArray(d?.body) ? d.body : [],
});

const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;
const PATH_SEGMENT = /^(?:[A-Za-z_][A-Za-z0-9_-]*|0|[1-9][0-9]*)$/;
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(["__proto__", "prototype", "constructor"]);

const PROTECTED_BOTH: ReadonlySet<string> = new Set([
  "authorization",
  "proxy-authorization",
  "x-gateway-key",
  "x-gateway-request-id",
  "host",
  "connection",
  "keep-alive",
  "content-length",
  "content-encoding",
  "transfer-encoding",
  "te",
  "trailer",
  "upgrade",
  "cookie",
  "set-cookie",
  "forwarded",
  "x-real-ip",
  "true-client-ip",
  "cdn-loop",
]);

/** Gateway, authentication and transport headers that generic rules may not touch (case-insensitive). */
export function isProtectedHeader(
  name: string,
  direction: Direction,
  extra: readonly string[] = [],
): boolean {
  const n = name.toLowerCase();
  if (
    PROTECTED_BOTH.has(n) ||
    n.startsWith("cf-") ||
    n.startsWith("proxy-") ||
    n.startsWith("x-forwarded-")
  ) {
    return true;
  }
  if (direction === "response" && n.startsWith("access-control-")) return true;
  return extra.some((e) => e.toLowerCase() === n);
}

/** Cleans rules for storage: names are trimmed, unused values are emptied, so equal rules compare equal. */
export function normalizeTransform(t: Transform): Transform {
  const side = (d: DirectionRules): DirectionRules => ({
    headers: d.headers.map((r) =>
      r.action === "remove"
        ? { action: "remove", name: r.name.trim(), value: "", source: "custom" }
        : {
            action: "set",
            name: r.name.trim(),
            value: r.source === "custom" ? r.value : "",
            source: r.source,
          },
    ),
    body: d.body.map((r) => ({
      action: r.action,
      path: r.path.trim(),
      value: r.source === "custom" ? r.value.trim() : "",
      source: r.source,
    })),
  });
  return { request: side(t.request), response: side(t.response) };
}

export type RuleIssue = { where: string; message: string };

export function parsePath(path: string): string[] | null {
  if (!path) return null;
  const segments = path.split(".");
  if (!segments.every((s) => PATH_SEGMENT.test(s) && !FORBIDDEN_KEYS.has(s))) return null;
  return segments;
}

/** Parses a custom JSON value (any JSON type: string, number, boolean, null, array, object). */
export function parseCustomJson(text: string): { ok: true; value: unknown } | { ok: false } {
  const value = parseJson(text);
  return value === undefined ? { ok: false } : { ok: true, value };
}

/**
 * Checks a whole transform and returns every problem (empty when it is valid).
 * `protectedExtra` are header names that also may not be edited, such as the origin credential header.
 */
export function validateTransform(
  t: Transform,
  protectedExtra: readonly string[] = [],
): RuleIssue[] {
  const issues: RuleIssue[] = [];
  if (JSON.stringify(t).length > MAX_TRANSFORM_BYTES) {
    issues.push({
      where: "transform",
      message: `Rules are too large (limit ${MAX_TRANSFORM_BYTES} bytes)`,
    });
  }
  for (const direction of ["request", "response"] as const) {
    const side = t[direction];
    const label = direction === "request" ? "Request to origin" : "Response to caller";
    if (side.headers.length > MAX_RULES) {
      issues.push({
        where: `${direction}.headers`,
        message: `${label}: at most ${MAX_RULES} header rules`,
      });
    }
    if (side.body.length > MAX_RULES) {
      issues.push({
        where: `${direction}.body`,
        message: `${label}: at most ${MAX_RULES} body rules`,
      });
    }
    const seen = new Set<string>();
    side.headers.forEach((rule, i) => {
      const where = `${direction}.headers[${i}]`;
      if (!HEADER_NAME.test(rule.name) || rule.name.length > 128) {
        issues.push({ where, message: `${label}: "${rule.name}" is not a valid header name` });
        return;
      }
      if (isProtectedHeader(rule.name, direction, protectedExtra)) {
        issues.push({
          where,
          message: `${label}: ${rule.name} is a protected gateway, authentication or transport header`,
        });
      }
      const key = rule.name.toLowerCase();
      if (seen.has(key)) {
        issues.push({ where, message: `${label}: more than one rule for ${rule.name}` });
      }
      seen.add(key);
      if (rule.action === "set" && rule.source === "custom") {
        if (rule.value.length === 0) {
          issues.push({ where, message: `${label}: ${rule.name} needs a value` });
        }
        if (rule.value.length > MAX_HEADER_VALUE) {
          issues.push({ where, message: `${label}: ${rule.name} value is too long` });
        }
        if (/[\r\n\0]/.test(rule.value)) {
          issues.push({
            where,
            message: `${label}: ${rule.name} value may not contain line breaks`,
          });
        }
      }
    });
    side.body.forEach((rule, i) => {
      const where = `${direction}.body[${i}]`;
      if (!parsePath(rule.path)) {
        issues.push({
          where,
          message: `${label}: "${rule.path}" is not a valid JSON path (use keys and array positions joined by dots)`,
        });
      }
      if (rule.source === "custom") {
        if (rule.value.length > MAX_BODY_VALUE) {
          issues.push({ where, message: `${label}: value for ${rule.path} is too long` });
        } else if (!parseCustomJson(rule.value).ok) {
          issues.push({
            where,
            message: `${label}: value for ${rule.path} is not valid JSON (text needs quotes, for example "hello")`,
          });
        }
      }
    });
  }
  return issues;
}

export type RuleContext = {
  /** Shared by both directions: generated once before any rule runs. */
  requestId: string;
  /** Current time at the moment the rule runs; injectable for tests. */
  now?: () => Date;
};

export type RuleResult = {
  index: number;
  status: "applied" | "skipped";
  reason?: string | undefined;
};

function headerValueOf(rule: { source: RuleSource; value: string }, ctx: RuleContext): string {
  if (rule.source === "id") return ctx.requestId;
  if (rule.source === "time") return (ctx.now ? ctx.now() : new Date()).toISOString();
  return rule.value;
}

/** Applies header rules in order. Header names match case-insensitively. */
export function applyHeaderRules(
  headers: Headers,
  rules: readonly HeaderRule[],
  ctx: RuleContext,
): RuleResult[] {
  return rules.map((rule, index) => {
    try {
      if (rule.action === "remove") {
        headers.delete(rule.name);
      } else {
        headers.set(rule.name, headerValueOf(rule, ctx));
      }
      return { index, status: "applied" as const };
    } catch (error) {
      // Headers refuse an invalid name or value with a TypeError.
      if (!(error instanceof TypeError)) throw error;
      return { index, status: "skipped" as const, reason: "The header could not be set" };
    }
  });
}

type Container = Record<string, unknown> | unknown[];

function walk(root: unknown, segments: string[]): unknown {
  let current: unknown = root;
  for (const segment of segments) {
    if (Array.isArray(current)) {
      if (!/^(0|[1-9][0-9]*)$/.test(segment)) return undefined;
      const index = Number(segment);
      if (index >= current.length) return undefined;
      current = current[index];
    } else if (current !== null && typeof current === "object") {
      if (!Object.hasOwn(current, segment)) return undefined;
      current = (current as Record<string, unknown>)[segment];
    } else {
      return undefined;
    }
  }
  return current;
}

function bodyValueOf(rule: BodyRule, ctx: RuleContext): unknown {
  if (rule.source === "id") return ctx.requestId;
  if (rule.source === "time") return (ctx.now ? ctx.now() : new Date()).toISOString();
  const parsed = parseCustomJson(rule.value);
  return parsed.ok ? parsed.value : undefined;
}

/** Applies one JSON rule to a parsed document. Returns a reason when it does not apply. */
export function applyBodyRule(
  root: unknown,
  rule: BodyRule,
  ctx: RuleContext,
): { ok: true } | { ok: false; reason: string } {
  const segments = parsePath(rule.path);
  if (!segments) return { ok: false, reason: "Invalid path" };
  if (rule.source === "custom" && !parseCustomJson(rule.value).ok) {
    return { ok: false, reason: "The value is not valid JSON" };
  }
  const last = segments[segments.length - 1]!;
  const parent = walk(root, segments.slice(0, -1));
  if (parent === undefined || parent === null || typeof parent !== "object") {
    return { ok: false, reason: "The parent of this path does not exist" };
  }
  const value = bodyValueOf(rule, ctx);
  if (rule.action === "append") {
    const target = walk(parent, [last]);
    if (!Array.isArray(target)) return { ok: false, reason: "The path is not an existing array" };
    target.push(value);
    return { ok: true };
  }
  if (Array.isArray(parent)) {
    if (rule.action === "create") {
      return { ok: false, reason: "Cannot create a key inside an array" };
    }
    if (!/^(0|[1-9][0-9]*)$/.test(last) || Number(last) >= parent.length) {
      return { ok: false, reason: "The array position does not exist" };
    }
    parent[Number(last)] = value;
    return { ok: true };
  }
  const object = parent as Container as Record<string, unknown>;
  const exists = Object.hasOwn(object, last);
  if (rule.action === "replace") {
    if (!exists) return { ok: false, reason: "The key does not exist (use Create key)" };
  } else if (exists) {
    return { ok: false, reason: "The key already exists (use Replace value)" };
  }
  object[last] = value;
  return { ok: true };
}

export type BodyOutcome = {
  /** The new body text, or null when the body was left as it was. */
  text: string | null;
  results: RuleResult[];
  /** Why every rule was skipped when the body was not JSON, or too big. */
  note?: string;
};

/** Applies JSON rules, in order, to a body given as text. Non-JSON or oversized bodies pass through. */
export function applyBodyRules(
  text: string,
  rules: readonly BodyRule[],
  ctx: RuleContext,
): BodyOutcome {
  if (rules.length === 0) return { text: null, results: [] };
  const skipAll = (reason: string): BodyOutcome => ({
    text: null,
    results: rules.map((_, index) => ({ index, status: "skipped" as const, reason })),
    note: reason,
  });
  if (text.length > JSON_BODY_LIMIT) {
    return skipAll("The body is larger than 1 MiB, so it passes through unchanged");
  }
  const root = parseJson(text);
  if (root === undefined) return skipAll("The body is not JSON, so it passes through unchanged");
  if (root === null || typeof root !== "object") {
    return skipAll("The body is not a JSON object or array, so it passes through unchanged");
  }
  let changed = false;
  const results = rules.map((rule, index): RuleResult => {
    const outcome = applyBodyRule(root, rule, ctx);
    if (outcome.ok) {
      changed = true;
      return { index, status: "applied" };
    }
    return { index, status: "skipped", reason: outcome.reason };
  });
  return { text: changed ? JSON.stringify(root) : null, results };
}

/** True when the content type says the body is JSON (application/json, +json, case-insensitive). */
export function isJsonContentType(contentType: string | null | undefined): boolean {
  if (!contentType) return false;
  const base = contentType.split(";")[0]!.trim().toLowerCase();
  return base === "application/json" || base.endsWith("+json");
}

/** Reads a stream into text, stopping at `limit` bytes. `rest` is what was read so far when it is over the limit. */
export async function readBounded(
  body: ReadableStream<Uint8Array>,
  limit: number,
): Promise<
  { complete: true; bytes: Uint8Array } | { complete: false; stream: ReadableStream<Uint8Array> }
> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const c of chunks) {
        bytes.set(c, offset);
        offset += c.length;
      }
      return { complete: true, bytes };
    }
    chunks.push(value);
    size += value.length;
    if (size > limit) {
      const queued = [...chunks];
      const stream = new ReadableStream<Uint8Array>({
        pull: async (controller) => {
          const next = queued.shift();
          if (next) {
            controller.enqueue(next);
            return;
          }
          try {
            const r = await reader.read();
            if (r.done) controller.close();
            else controller.enqueue(r.value);
          } catch (error) {
            controller.error(error);
          }
        },
        cancel: (reason) => reader.cancel(reason),
      });
      return { complete: false, stream };
    }
  }
}
