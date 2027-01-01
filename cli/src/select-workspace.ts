import { CliError } from "./cli-error.ts";
import type { Flags } from "./flags.ts";
import type { Io } from "./io.ts";
import { parseFolderFile } from "./store/parse-folder-file.ts";
import type { Store } from "./store/store.ts";
import { validName } from "./store/valid-name.ts";

/** The workspace a command uses, and where its name comes from. */
export type Selection = { name: string; source: "flag" | "environment" | "folder" | "default" };

/** What a workspace can be chosen from. */
export type SelectionSources = { readonly flags: Flags; readonly io: Io; readonly store: Store };

async function findWorkspace({
  flags,
  io,
  store,
}: SelectionSources): Promise<Selection | undefined> {
  const flag = flags.get("workspace");
  if (flag === true) throw new CliError("--workspace needs a name.");
  if (flag !== undefined) return { name: flag, source: "flag" };
  const variable = io.env.APIGATE_WORKSPACE;
  if (variable) return { name: variable, source: "environment" };
  const folder = await io.readFolderFile();
  if (folder !== undefined) return { name: parseFolderFile(folder), source: "folder" };
  const standard = store.defaultWorkspace;
  return standard ? { name: standard, source: "default" } : undefined;
}

/** Which saved workspace a command uses: --workspace, then APIGATE_WORKSPACE, then this folder's .apigate file, then the default. */
export async function selectWorkspace(sources: SelectionSources): Promise<Selection | undefined> {
  const selection = await findWorkspace(sources);
  if (selection && !validName(selection.name)) {
    throw new CliError(
      `"${selection.name}" is not a valid workspace name (letters, digits, ".", "-" and "_").`,
    );
  }
  return selection;
}
