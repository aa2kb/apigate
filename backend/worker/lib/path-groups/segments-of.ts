/** The segments of a path that starts with a slash; `/` has none. */
export function segmentsOf(path: string): string[] {
  return path === "/" ? [] : path.slice(1).split("/");
}
