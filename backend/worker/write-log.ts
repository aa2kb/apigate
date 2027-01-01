import { errorCode } from "./lib/error-code";

/** What one line about a problem or an event says. Ids and codes only: no message, email address, link or query value. */
export type LogLine = {
  readonly level: "error" | "info" | "warn";
  /** Stable name of the operation, such as `gateway.usage`. */
  readonly operation: string;
  /** What went wrong. Only its code is written. */
  readonly error: unknown;
  /** Id of the request, message or record this line is about. */
  readonly traceId?: string | undefined;
};

/** The result of a job, such as the counts of a cron run. Never personal data. */
export type JobResult = {
  readonly level: "log";
  readonly result: Readonly<Record<string, string | number | boolean>>;
};

/** A directory sync stopped before making changes. No user details are logged. */
export type ReconciliationWarning = {
  readonly level: "warn";
  readonly operation: "clerk.reconciliation.stopped";
  readonly missing: number;
  readonly total: number;
};

function failureFacts({ level, operation, error, traceId }: LogLine): Record<string, unknown> {
  return { level, operation, code: errorCode(error), traceId };
}

function logFacts(entry: LogLine | JobResult | ReconciliationWarning): Record<string, unknown> {
  if (entry.level === "log") return entry.result;
  if ("error" in entry) return failureFacts(entry);
  const { level, operation, missing, total } = entry;
  return { level, operation, missing, total };
}

/** Writes one JSON line to the Worker's log. The only place in the backend that logs. */
export function writeLog(entry: LogLine | JobResult | ReconciliationWarning): void {
  const line = JSON.stringify(logFacts(entry));
  // oxlint-disable-next-line no-console -- The one file that writes logs; a Worker can only log through console
  const print = { error: console.error, info: console.info, warn: console.warn, log: console.log };
  print[entry.level](line);
}
