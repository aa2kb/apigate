import type { Flags } from "./flags.ts";

/** Whether a switch is on. Any value turns it on, except an empty one (`--version=`). */
export function hasFlag(flags: Flags, name: string): boolean {
  const value = flags.get(name);
  return value !== undefined && value !== "";
}
