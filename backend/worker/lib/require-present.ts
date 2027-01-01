/** Returns a value that always exists, such as the row an insert returns; throws when it is missing. */
export function requirePresent<Value>(value: Value | undefined, what: string): Value {
  if (value === undefined) throw new Error(`Missing ${what}`);
  return value;
}
