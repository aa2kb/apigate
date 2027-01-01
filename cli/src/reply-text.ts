/** Apply the CLI fallback to nullish JSON only. Preserve empty strings, zero and false. */
export function replyText(value: unknown, fallback: string): string {
  const displayed = String(value);
  return value === null || value === undefined ? fallback : displayed;
}
