import { env } from "cloudflare:workers";

import { slugProblem } from "../../lib/slugs";

/** Additional labels belong to the operator of the DNS zone. */
export function zoneProblemForGateway(slug: string): string | null {
  const reserved = "RESERVED_ZONE_LABELS" in env ? env.RESERVED_ZONE_LABELS : "";
  const labels = (typeof reserved === "string" ? reserved : "").toLowerCase().split(/[\s,]+/);
  return labels.includes(slug) ? "This name is reserved" : slugProblem(slug);
}
