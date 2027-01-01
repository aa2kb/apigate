/** A text that was left out or is empty counts as not set. */
export function blankToNull(value: string | undefined): string | null {
  return value === undefined || value === "" ? null : value;
}
