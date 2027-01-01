import { percentOf } from "./percent-of";

/** Share of requests without an error in percent; 100 without traffic. */
export function successRate({ requests, errors }: { requests: number; errors: number }): number {
  return requests ? percentOf(requests - errors, requests) : 100;
}
