/** What to write instead, where following the linter would take away what the compiler knows. */
const advice: ReadonlyMap<string, string> = new Map([
  [
    "Unexpected implicit coercion to boolean",
    "Compare instead, such as `row !== undefined`. After `Boolean(row)` the compiler no longer knows that there is a row.",
  ],
]);

/** Adds our own advice to a message of the linter, when there is any. */
export function addAdvice(message: string): string {
  const extra = advice.get(message);
  return extra === undefined ? message : `${message}. ${extra}`;
}
