import { ReadOnlyViolationError as ReadOnlyViolation } from "./read-only-violation";

export { ReadOnlyViolationError as ReadOnlyViolation } from "./read-only-violation";
export { isReadDatabase } from "./is-read-database";
export { markReadDatabase } from "./mark-read-database";

/** Reject non-read SQL before it reaches the driver. */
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
