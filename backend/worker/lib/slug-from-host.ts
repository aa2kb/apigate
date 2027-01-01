import { LABEL } from "./hostname-label";

/** The team label of `{label}.{baseDomain}`, else null. */
export function slugFromHost(host: string, baseDomain: string): string | null {
  const suffix = `.${baseDomain}`;
  if (!host.endsWith(suffix)) return null;
  const label = host.slice(0, -suffix.length);
  return LABEL.test(label) ? label : null;
}
