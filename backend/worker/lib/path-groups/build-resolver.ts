import { compileRule } from "./compile-rule";
import type { Learned } from "./learn-key";
import type { GroupRule } from "./model";

/** Everything needed to find the route of a path: compiled rules and learned positions. */
export type Resolver = {
  rules: { rule: GroupRule; test: (path: string) => boolean }[];
  learned: Learned;
};

/** Compiles stored rules, oldest first. Rules that no longer compile are skipped. */
export function buildResolver(rules: GroupRule[], learned: Learned = new Set()): Resolver {
  const compiled: Resolver["rules"] = [];
  for (const rule of rules) {
    const result = compileRule(rule);
    if (result.ok) compiled.push({ rule, test: result.test });
  }
  return { rules: compiled, learned };
}
