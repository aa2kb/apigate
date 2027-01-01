type Direction = { headers: unknown[]; body: unknown[] };
/** Complete the omitted rule lists in a transform fixture. */
export const rules = (t: {
  request?: Partial<Direction>;
  response?: Partial<Direction>;
}): { request: Direction; response: Direction } => ({
  request: { headers: t.request?.headers ?? [], body: t.request?.body ?? [] },
  response: { headers: t.response?.headers ?? [], body: t.response?.body ?? [] },
});
