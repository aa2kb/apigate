import { badRequest } from "../../lib/errors";
import { labels } from "../../schemas-identity";
import type { Rule, Settings } from "../../schemas-identity";
import { checkField } from "./check-field";
import { checkTrust } from "./check-trust";
import { describeField } from "./describe-field";

const HIDDEN_VALUE = "[redacted]";

type Sample = { field: string; source: string; value: string };

function checkMappings({ jwt, fields, automatic }: Rule): void {
  const mapped = Object.keys(fields).length > 0;
  if (jwt && fields.id && fields.id.from !== "jwt") {
    throw badRequest("When JWT verification is enabled, use the verified subject as ID");
  }
  if (automatic && mapped) {
    throw badRequest("Reset mappings before returning to automatic discovery");
  }
  if (!automatic && mapped && !fields.id) throw badRequest("Map a stable ID first");
}

function automaticSource({ jwt, server }: Rule): string {
  if (jwt) return "jwt · sub";
  return server ? "Trusted server · awaiting observation" : "Unidentified";
}

/** Checks a rule against the current settings of its endpoint and shows where each field comes from. */
export async function checkRule(rule: Rule, current: Settings): Promise<{ sample: Sample[] }> {
  await checkTrust(rule, current.keys);
  checkMappings(rule);
  const sample: Sample[] = [];
  for (const field of labels) {
    const mapping = rule.fields[field];
    if (!mapping) continue;
    checkField(rule, field, mapping);
    sample.push({ field, source: describeField(mapping), value: HIDDEN_VALUE });
  }
  if (rule.automatic) {
    sample.push({ field: "id", source: automaticSource(rule), value: HIDDEN_VALUE });
  }
  return { sample };
}
