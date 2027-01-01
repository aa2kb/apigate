import { badRequest } from "../../lib/errors";
import { compileRule } from "../../lib/path-groups";
import type { RuleDef, RuleKind, RuleMethod } from "../../lib/path-groups";

/** Reads the one rule a request body describes (pattern or regex) and checks that it is supported. */
export function ruleFromBody(body: {
  method: RuleMethod;
  pattern?: string | undefined;
  regex?: string | undefined;
}): RuleDef {
  const kind: RuleKind = body.regex === undefined ? "pattern" : "regex";
  const pattern = (body.regex ?? body.pattern ?? "").trim();
  const compiled = compileRule({ kind, pattern });
  if (!compiled.ok) throw badRequest(compiled.error);
  return { method: body.method, kind, pattern };
}
