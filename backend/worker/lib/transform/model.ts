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

export type RuleIssue = { where: string; message: string };
