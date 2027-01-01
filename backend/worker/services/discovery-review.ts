import { createDb } from "../../db/client";
import type { Db } from "../../db/client";
import { integrations } from "../../db/schema";
import { isRouteWord, METHOD_CHOICES } from "../lib/path-groups";
import { requirePresent } from "../lib/require-present";
import type { Bindings } from "../types";
import { writeLog } from "../write-log";
import { load, observe, save } from "./discovery";
import { remember } from "./discovery-model";
import type { Decisions, Tree } from "./discovery-model";
import { AI_MODEL } from "./path-group-ai";
import { readReviewList } from "./review-list";

const CAP = 12;
const DAY = 86_400_000;
const words: ReadonlySet<string> = new Set(
  "cases comments messages messaging inbox send delivery tickets contacts profiles tasks projects files jobs subscriptions customers teams organizations invoices payments sessions".split(
    " ",
  ),
);

// Positive vocabulary only. Neither database IDs nor customer labels leave the Worker.
export function sanitize(path: string) {
  const parts = path
    .replace(/[?#].*$/s, "")
    .split("/")
    .slice(1);
  if (parts.length > 8) return null;
  const safe = parts.map((p) => (words.has(p) || isRouteWord(p) ? p.toLowerCase() : "{value}"));
  return safe.some((p) => p !== "{value}") ? `/${safe.join("/")}` : null;
}

function candidates(tree: Tree, state: Decisions) {
  const result = [];
  for (const endpoint of tree) {
    const targets = endpoint.groups.filter((g) => sanitize(g.prefix) === g.prefix).slice(0, 8);
    if (targets.length === 0) continue;
    for (const api of endpoint.ungrouped.apis) {
      if (state.endpoints[endpoint.id]?.choices[api.id]) continue;
      const template = sanitize(api.path);
      if (!template || !METHOD_CHOICES.some((m) => m === api.method)) continue;
      result.push({
        endpoint: endpoint.id,
        id: api.id,
        targets,
        input: {
          template: `${api.method} ${template}`,
          requests: api.requests,
          prefixes: targets.map((g) => g.prefix),
        },
      });
      if (result.length === CAP + 1) return result;
    }
  }
  return result;
}

function validMatch(match: unknown, prefixes: readonly string[] = []): boolean {
  return match === null || (typeof match === "string" && prefixes.includes(match));
}

const dayOf = (at: number): number => Math.floor(at / DAY);

export async function reviewTeam(
  db: Db,
  env: Pick<Bindings, "CF_ACCOUNT_ID" | "CF_ANALYTICS_TOKEN" | "OPENAI_API_KEY">,
  teamId: string,
  now: number,
  fetcher = fetch,
) {
  const snapshot = await load(db, teamId);
  const { state } = snapshot;
  const isReviewed = state.review.at !== null && dayOf(state.review.at) >= dayOf(now);
  if (!state.enabled || isReviewed) return;
  const report = await observe(db, env, snapshot);
  if (!report.available || report.truncated) {
    state.review = {
      at: now,
      reviewed: 0,
      assigned: 0,
      status: report.truncated ? "Partial traffic" : "Unavailable",
    };
    await save(db, snapshot);
    return;
  }
  remember(state, report.endpoints);
  const pending = candidates(report.endpoints, state);
  const batch = pending.slice(0, CAP);
  const review = {
    at: now,
    reviewed: 0,
    assigned: 0,
    status: batch.length === 0 ? "Skipped" : env.OPENAI_API_KEY ? "Running" : "Unavailable",
  };
  state.review = review;
  await save(db, snapshot);
  if (review.status !== "Running") return;
  try {
    const res = await fetcher("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: {
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: AI_MODEL,
        max_completion_tokens: 600,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              'Return JSON {"matches":[...]} in input order. For each route template select its clearly related prefix from its own list. Use null if uncertain. Never invent a prefix.',
          },
          { role: "user", content: JSON.stringify(batch.map((b) => b.input)) },
        ],
      }),
    });
    if (!res.ok) throw new Error();
    const matches = readReviewList(await res.json(), "matches");
    if (
      matches.length !== batch.length ||
      matches.some((match, index) => !validMatch(match, batch[index]?.input.prefixes))
    ) {
      throw new Error("Invalid review matches");
    }
    for (const [i, route] of batch.entries()) {
      const family = route.targets.find((g) => g.prefix === matches[i]);
      const decisions = requirePresent(state.endpoints[route.endpoint], "endpoint decisions");
      decisions.choices[route.id] = family
        ? { groupId: family.id, source: "AI" }
        : { groupId: null, source: "Ungrouped" };
      if (family) review.assigned++;
    }
    review.reviewed = batch.length;
    review.status = pending.length > CAP ? "Capped" : "Complete";
  } catch (error) {
    review.status = "Failed";
    writeLog({ level: "error", operation: "discovery.review", error, traceId: teamId });
  }
  // A manual edit made during inference wins. Never write an obsolete tree back.
  await save(db, snapshot);
}

export async function dailyReview(env: Bindings, now = Date.now()) {
  if (!env.CF_ANALYTICS_TOKEN || new Date(now).getUTCHours() !== 2) return;
  const db = createDb(env);
  const teams = await db.selectDistinct({ id: integrations.teamId }).from(integrations);
  for (let i = 0; i < teams.length; i += 4) {
    const results = await Promise.allSettled(
      teams.slice(i, i + 4).map((t) => reviewTeam(db, env, t.id, now)),
    );
    for (const r of results) {
      if (r.status === "rejected") console.warn("Discovery review incomplete");
    }
  }
}
