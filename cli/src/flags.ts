/** The flags of a command line. A flag without a value is true. */
export type Flags = ReadonlyMap<string, string | true>;

/** The text of a flag, or nothing when it is missing or has no value. */
export function flagText(flags: Flags, name: string): string | undefined {
  const value = flags.get(name);
  return typeof value === "string" ? value : undefined;
}
