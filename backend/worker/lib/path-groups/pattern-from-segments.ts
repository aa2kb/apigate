export type SampleSegment = { text: string; variable: boolean };

/** `{id}` for the first variable segment, then `{segmentN}`. */
export function patternFromSegments(segments: SampleSegment[]): string {
  const first = segments.findIndex((segment) => segment.variable);
  const parts = segments.map(({ text, variable }, index) => {
    if (!variable) return text;
    return index === first ? "{id}" : `{segment${index + 1}}`;
  });
  return `/${parts.join("/")}`;
}
