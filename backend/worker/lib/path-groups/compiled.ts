/** A rule that is ready to match paths, or why it cannot be used. */
export type Compiled =
  | { ok: true; test: (path: string) => boolean; label: string }
  | { ok: false; error: string };
