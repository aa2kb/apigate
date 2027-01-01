/** Returns a named entry, and fails the test when it is not there. */
export function pickEntry<Entry>(entries: Readonly<Record<string, Entry>>, name: string): Entry {
  const entry = entries[name];
  if (entry === undefined) throw new Error(`There is no entry ${name}`);
  return entry;
}
