import { badRequest } from "../../lib/errors";

const ROUTE_PATH = /^\/[A-Za-z0-9/_~.%+-]*$/;

/** A gateway path such as /invoices without a trailing slash; null when there is none. */
export function normalizeRoutePath(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim().replace(/\/+$/, "");
  if (trimmed === "") return null;
  if (
    !ROUTE_PATH.test(trimmed) ||
    trimmed.split("/").includes("..") ||
    /^\/in_[0-9a-z]{16}(\/|$)/.test(trimmed)
  ) {
    throw badRequest("Enter a gateway path beginning with /, without a query or fragment.");
  }
  return trimmed;
}
