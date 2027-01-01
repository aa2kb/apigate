import { readMark } from "./read-mark";

/** Mark a read-only database handle for optional maintenance checks. */
export function markReadDatabase<T extends object>(db: T): T {
  return Object.assign(db, { [readMark]: true });
}
