import { CliError } from "./cli-error.ts";
import type { Store } from "./store/store.ts";

/** The error for a workspace that is not saved, with the names that are. */
export function unknownWorkspace(store: Store, name: string): CliError {
  const names = Object.keys(store.workspaces).toSorted();
  const saved =
    names.length > 0 ? `Saved workspaces: ${names.join(", ")}.` : "No workspaces are saved yet.";
  return new CliError(
    `No workspace "${name}". ${saved} Save one with \`apigate login --workspace ${name} --token apt_…\`.`,
  );
}
