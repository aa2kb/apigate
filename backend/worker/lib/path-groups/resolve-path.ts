import { autoTemplate } from "./auto-template";
import type { Resolver } from "./build-resolver";
import { ANY } from "./model";
import type { Source } from "./model";

/** A call to find the route of. `at` is its time in ms; without it every rule applies. */
export type ResolvedCall = { method: string; path: string; at?: number | undefined };
export type Resolution = { template: string; source: Source; name?: string; ruleId?: string };

/** Explicit rules first, then learned positions, then formats. Rules saved without regroup only apply from their start. */
export function resolvePath(resolver: Resolver, { method, path, at }: ResolvedCall): Resolution {
  for (const { rule, test } of resolver.rules) {
    if (at !== undefined && rule.appliesFrom > at) continue;
    if ((rule.method === ANY || rule.method === method) && test(path)) {
      return { template: rule.pattern, source: "Direct", name: rule.name, ruleId: rule.id };
    }
  }
  return autoTemplate(path, resolver.learned);
}
