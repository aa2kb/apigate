/** Analytics Engine returns "YYYY-MM-DD hh:mm:ss" in UTC. */
export function parseTime(text: string): number {
  return Date.parse(`${text.replace(" ", "T")}Z`);
}
