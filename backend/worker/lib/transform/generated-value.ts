import type { RuleContext, RuleSource } from "./model";

/** The value the gateway fills in itself: the request ID or the current time; null for a custom value. */
export function generatedValue(source: RuleSource, ctx: RuleContext): string | null {
  if (source === "id") return ctx.requestId;
  if (source === "time") return (ctx.now ? ctx.now() : new Date()).toISOString();
  return null;
}
