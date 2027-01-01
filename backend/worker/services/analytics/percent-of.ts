/** Share of a total in percent, with one decimal; 0 when the total is 0. */
export function percentOf(part: number, total: number): number {
  return total ? Math.round((part / total) * 1000) / 10 : 0;
}
