import type { Mapping } from "../../schemas-identity";

/** Where a field comes from, as shown in the console and kept with each value: `header · x-user-id`. */
export function describeField(mapping: Mapping): string {
  return `${mapping.from} · ${mapping.path}`;
}
