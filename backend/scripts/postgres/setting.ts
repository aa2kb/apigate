/** PostgreSQL test tools treat empty environment settings as unset. */
export function setting(value: string | undefined): string | undefined {
  return value === "" ? undefined : value;
}
