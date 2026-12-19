import labels from "./zone.json";

/** A starter policy. Operators must add their DNS records, brands and protected labels. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set(labels);

/** Words a label may not contain anywhere (our brand and look-alike tricks). */
export const RESERVED_PARTS = ["apigate", "cloudflare", "paypal", "microsoft", "google", "github", "official", "phishing"];

/** Infrastructure-looking labels with numbers or versions: v1, api2, ns3, mx10, smtp1, node-2, … */
const RESERVED_PATTERN = /^(v\d+|(api|app|cdn|dns|edge|gw|mail|mx|node|ns|smtp|srv|server|web|www|worker)-?\d+)$/;

/** True when no team may use this (already normalized) label. */
export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug) || RESERVED_PATTERN.test(slug) || RESERVED_PARTS.some((part) => slug.includes(part));
}
