import { isRecord } from "../is-record";
import { generatedValue } from "./generated-value";
import type { BodyRule, RuleContext } from "./model";
import { parseCustomJson } from "./parse-custom-json";
import { parsePath } from "./parse-path";

type Applied = { ok: true } | { ok: false; reason: string };
type Container = Record<string, unknown> | unknown[];

const ARRAY_POSITION = /^(0|[1-9][0-9]*)$/;
const refuse = (reason: string): Applied => ({ ok: false, reason });

function hasPosition(list: unknown[], segment: string): boolean {
  return ARRAY_POSITION.test(segment) && Number(segment) < list.length;
}

function childOf(parent: unknown, segment: string): unknown {
  if (Array.isArray(parent)) {
    const list: unknown[] = parent;
    return hasPosition(list, segment) ? list[Number(segment)] : undefined;
  }
  return isRecord(parent) && Object.hasOwn(parent, segment) ? parent[segment] : undefined;
}

function findContainer(root: unknown, segments: string[]): Container | null {
  let current = root;
  for (const segment of segments) current = childOf(current, segment);
  return Array.isArray(current) || isRecord(current) ? current : null;
}

function setPosition(list: unknown[], segment: string, value: unknown): Applied {
  if (!hasPosition(list, segment)) return refuse("The array position does not exist");
  list[Number(segment)] = value;
  return { ok: true };
}

function valueOf(rule: BodyRule, ctx: RuleContext): ReturnType<typeof parseCustomJson> {
  const generated = generatedValue(rule.source, ctx);
  return generated === null ? parseCustomJson(rule.value) : { ok: true, value: generated };
}

function changeContainer(
  parent: Container,
  key: string,
  { action, value }: { action: BodyRule["action"]; value: unknown },
): Applied {
  if (action === "append") {
    const target = childOf(parent, key);
    if (!Array.isArray(target)) return refuse("The path is not an existing array");
    target.push(value);
    return { ok: true };
  }
  if (Array.isArray(parent)) {
    if (action === "create") return refuse("Cannot create a key inside an array");
    return setPosition(parent, key, value);
  }
  const exists = Object.hasOwn(parent, key);
  if (action === "replace" && !exists) return refuse("The key does not exist (use Create key)");
  if (action === "create" && exists) return refuse("The key already exists (use Replace value)");
  parent[key] = value;
  return { ok: true };
}

/** Applies one JSON rule to a parsed document. Returns a reason when it does not apply. */
export function applyBodyRule(root: unknown, rule: BodyRule, ctx: RuleContext): Applied {
  const segments = parsePath(rule.path);
  const key = segments?.at(-1);
  if (!segments || key === undefined) return refuse("Invalid path");
  const value = valueOf(rule, ctx);
  if (!value.ok) return refuse("The value is not valid JSON");
  const parent = findContainer(root, segments.slice(0, -1));
  if (!parent) return refuse("The parent of this path does not exist");
  return changeContainer(parent, key, { action: rule.action, value: value.value });
}
