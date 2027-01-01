/** Application SQL is parameterized. Reject unknown statements, stacked SQL,
 * modifying CTEs and schema changes before the driver receives the query. */
export class ReadOnlyViolation extends Error {
  constructor() {
    super("Database writes are paused");
  }
}

export function requireRead(text: string): void {
  if (
    typeof text !== "string" ||
    !/^\s*(select|with)\b/i.test(text) ||
    /;|\b(insert|update|delete|merge|replace|returning|into|create|alter|drop|truncate|attach|detach|pragma|vacuum|reindex|analyze|copy|call|load_extension)\b/i.test(
      text,
    )
  ) {
    throw new ReadOnlyViolation();
  }
}

// Related read paths skip optional maintenance on these exact handles.
const readMark = Symbol("read-only database");
export const isReadDatabase = (db: object) => readMark in db;
export function markReadDatabase<T extends object>(db: T): T {
  return Object.assign(db, { [readMark]: true });
}
