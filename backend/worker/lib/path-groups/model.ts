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
