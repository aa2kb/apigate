/** Application SQL is parameterized. Reject unknown statements, stacked SQL,
 * modifying CTEs and schema changes before the driver receives the query. */
export class ReadOnlyViolationError extends Error {
  override name = "ReadOnlyViolationError";
  constructor() {
    super("Database writes are paused");
  }
}
