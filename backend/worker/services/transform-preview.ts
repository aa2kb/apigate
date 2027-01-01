import type { Connection } from "../../db/schema";
import { forwardableRequestHeaders, passableResponseHeaders } from "../gateway/upstream";
import { randomId } from "../lib/ids";
import { parseJson } from "../lib/parse-json";
import { requirePresent } from "../lib/require-present";
import {
  applyBodyRules,
  applyHeaderRules,
  emptyTransform,
  isJsonContentType,
  normalizeTransform,
  validateTransform,
} from "../lib/transform";
import type { Direction, RuleIssue, RuleResult, Transform } from "../lib/transform";
import type { DirectionRules, RuleContext } from "../lib/transform/model";
import { credentialHeader, isStaticProvider } from "../providers/static";
import { sampleFor } from "./sample-for";

export const MASK = "********";

export type PreviewInput = {
  direction: Direction;
  /** Rules to try (a draft); the endpoint's saved rules when left out. */
  transform?: Transform | undefined;
  headers?: Record<string, string> | undefined;
  body?: string | undefined;
  requestId?: string | undefined;
};

export type PreviewSide = { headers: Record<string, string>; body: string | null };
export type PreviewResult = {
  direction: Direction;
  requestId: string;
  /** The UTC time the "Current time" rules used. */
  time: string;
  before: PreviewSide;
  after: PreviewSide;
  results: { headers: RuleResult[]; body: RuleResult[] };
  issues: RuleIssue[];
  /** Why the body was left as it was (not JSON, too large); null otherwise. */
  note: string | null;
};

const toRecord = (headers: Headers): Record<string, string> => Object.fromEntries(headers);

/** Pretty-prints JSON for display; anything else is shown as it is. */
function display(text: string): string {
  const value = parseJson(text);
  return value === undefined ? text : JSON.stringify(value, null, 2);
}

function maskClientId(
  connection: Pick<Connection, "provider" | "providerConfig">,
  headers: Headers,
): void {
  if (connection.provider !== "oauth2") return;
  const header = connection.providerConfig?.apiKeyHeader?.trim();
  if (header) headers.set(header, MASK);
}

/** The credential the gateway adds last, shown masked so a preview never exposes a secret. */
function maskedCredential(
  connection: Pick<Connection, "provider" | "providerConfig"> | null | undefined,
  headers: Headers,
): void {
  if (!connection) return;
  if (connection.provider === "api_key") {
    const name = credentialHeader(connection);
    if (name) headers.set(name, MASK);
  } else if (connection.provider === "basic") {
    headers.set("authorization", `Basic ${MASK}`);
  } else if (connection.provider === "bearer" || !isStaticProvider(connection.provider)) {
    headers.set("authorization", `Bearer ${MASK}`);
    maskClientId(connection, headers);
  }
}

type Plan = {
  direction: Direction;
  rules: DirectionRules;
  bad: (where: string) => RuleIssue | undefined;
  ctx: RuleContext;
};

function previewHeaders(headers: Headers, { direction, rules, bad, ctx }: Plan): RuleResult[] {
  const validHeaderRules = rules.headers
    .map((rule, index) => ({ rule, index }))
    .filter(({ index }) => !bad(`${direction}.headers[${index}]`));
  const headerResults = applyHeaderRules(
    headers,
    validHeaderRules.map((entry) => entry.rule),
    ctx,
  ).map((entry, i): RuleResult => ({
    ...entry,
    index: requirePresent(validHeaderRules[i], "preview header rule").index,
  }));
  const allHeaderResults = rules.headers.map(
    (_, index): RuleResult =>
      headerResults.find((entry) => entry.index === index) ?? {
        index,
        status: "skipped",
        reason: bad(`${direction}.headers[${index}]`)?.message,
      },
  );

  return allHeaderResults;
}

function previewBody(
  beforeHeaders: Headers,
  beforeBody: string,
  { direction, rules, bad, ctx }: Plan,
): { afterBody: string; allBodyResults: RuleResult[]; note: string | null } {
  let note: string | null = null;
  let afterBody = beforeBody;
  const validBodyRules = rules.body
    .map((rule, index) => ({ rule, index }))
    .filter(({ index }) => !bad(`${direction}.body[${index}]`));
  let bodyResults: RuleResult[] = [];
  if (validBodyRules.length > 0) {
    if (isJsonContentType(beforeHeaders.get("content-type"))) {
      const outcome = applyBodyRules(
        beforeBody,
        validBodyRules.map((entry) => entry.rule),
        ctx,
      );
      note = outcome.note ?? null;
      bodyResults = outcome.results.map((entry) => ({
        ...entry,
        index: requirePresent(validBodyRules[entry.index], "preview body rule").index,
      }));
      if (outcome.text !== null) afterBody = outcome.text;
    } else {
      const reason = "The body isn't sent as application/json, so it passes through unchanged";
      note = reason;
      bodyResults = validBodyRules.map(({ index }) => ({
        index,
        status: "skipped",
        reason,
      }));
    }
  }
  const allBodyResults = rules.body.map(
    (_, index): RuleResult =>
      bodyResults.find((entry) => entry.index === index) ?? {
        index,
        status: "skipped",
        reason: bad(`${direction}.body[${index}]`)?.message,
      },
  );

  return { afterBody, allBodyResults, note };
}

/** Runs the rules on a sample and shows before and after, without calling any origin. Rules with problems are reported and skipped. */
export function previewTransform(
  input: PreviewInput,
  saved: Transform | undefined,
  connection: Pick<Connection, "provider" | "providerConfig"> | null | undefined,
): PreviewResult {
  const { direction } = input;
  const transform = normalizeTransform(input.transform ?? saved ?? emptyTransform());
  const protectedExtra = connection
    ? [credentialHeader(connection)].filter((h): h is string => Boolean(h))
    : [];
  const issues = validateTransform(transform, protectedExtra);
  const bad = (where: string): RuleIssue | undefined => issues.find((i) => i.where === where);
  const rules = transform[direction];
  const requestId =
    input.requestId && /^[0-9a-z]{4,32}$/i.test(input.requestId) ? input.requestId : randomId(12);
  const at = new Date();
  const ctx = { requestId, now: () => at };

  const plan = { direction, rules, bad, ctx };
  const sample = sampleFor(direction);
  const beforeHeaders = new Headers(input.headers ?? sample.headers);
  const beforeBody = input.body ?? sample.body;

  // Same steps as the gateway: strip what is never forwarded, run the rules, then (requests only) add the credential.
  const headers =
    direction === "request"
      ? forwardableRequestHeaders(beforeHeaders)
      : passableResponseHeaders(beforeHeaders);
  const allHeaderResults = previewHeaders(headers, plan);
  if (direction === "request") maskedCredential(connection, headers);

  const { afterBody, allBodyResults, note } = previewBody(beforeHeaders, beforeBody, plan);
  return {
    direction,
    requestId,
    time: at.toISOString(),
    before: { headers: toRecord(beforeHeaders), body: display(beforeBody) },
    after: { headers: toRecord(headers), body: display(afterBody) },
    results: { headers: allHeaderResults, body: allBodyResults },
    issues,
    note,
  };
}
