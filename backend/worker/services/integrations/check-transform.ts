import type { Connection } from "../../../db/schema";
import { badRequest } from "../../lib/errors";
import { normalizeTransform, validateTransform } from "../../lib/transform";
import type { Transform } from "../../lib/transform";
import { credentialHeader } from "../../providers/static";

/** Validates and cleans the rules. Rules may not touch the header the origin credential is sent in. */
export function checkTransform(
  transform: Transform,
  connection: Pick<Connection, "provider" | "providerConfig"> | null | undefined,
): Transform {
  const clean = normalizeTransform(transform);
  const header = connection ? credentialHeader(connection) : null;
  const protectedExtra = header ? [header] : [];
  const issues = validateTransform(clean, protectedExtra);
  if (issues.length > 0) throw badRequest(`${issues.map((issue) => issue.message).join(". ")}.`);
  return clean;
}
