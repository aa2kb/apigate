import { errorCode } from "./lib/error-code";

/** What one log line says. Ids and codes only: no message, email address, link or query value. */
export type LogLine = {
  readonly level: "error" | "info" | "warn";
  /** Stable name of the operation, such as `gateway.usage`. */
  readonly operation: string;
  /** What went wrong. Only its code is written. */
  readonly error: unknown;
  /** Id of the request, message or record this line is about. */
  readonly traceId?: string | undefined;
};

/** Writes one JSON line to the Worker's log. The only place in the backend that logs. */
export function writeLog({ level, operation, error, traceId }: LogLine): void {
  const line = JSON.stringify({ level, operation, code: errorCode(error), traceId });
  // oxlint-disable-next-line no-console -- The one file that writes logs; a Worker can only log through console
  const print = { error: console.error, info: console.info, warn: console.warn };
  print[level](line);
}
