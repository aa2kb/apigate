/** The message of a thrown value, or undefined when it has none. */
export function errorMessage(error: unknown): unknown {
  const hasProperties = typeof error === "object" || typeof error === "function";
  return hasProperties && error !== null && "message" in error ? error.message : undefined;
}
