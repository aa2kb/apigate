function hasFields(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Read a JSON field only when used, keeping missing properties distinct from a missing parent. */
export function replyField(value: unknown, field: string): unknown {
  if (value === null || value === undefined) {
    throw new TypeError(`Cannot read properties of ${String(value)} (reading '${field}')`);
  }
  if (!hasFields(value)) return undefined;
  return value[field];
}
