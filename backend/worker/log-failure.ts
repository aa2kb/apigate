import { writeLog } from "./write-log";

type Failure<Fallback> = {
  readonly operation: string;
  /** What the caller works with instead. */
  readonly fallback: Fallback;
  readonly traceId?: string | undefined;
};

/** A `.catch()` handler for work the request can do without: logs the failure and answers with the fallback. */
export function logFailure<Fallback>(failure: Failure<Fallback>): (error: unknown) => Fallback {
  const { operation, fallback, traceId } = failure;
  return (error) => {
    writeLog({ level: "error", operation, error, traceId });
    return fallback;
  };
}
