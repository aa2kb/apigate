import { parseTree } from "./parse-tree.ts";
import type { Tree } from "./parse-tree.ts";
import { StoreError } from "./store-error.ts";
import { validName } from "./valid-name.ts";

function parseFolderTree(text: string): Tree {
  try {
    return parseTree(text);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    throw new StoreError(`.apigate in this folder: ${error.message}`, { cause: error });
  }
}

/**
 * A folder's `.apigate` file: `workspace: <name>` and nothing secret. Returns the name, or throws when the file is not
 * that shape, so a broken file stops the command instead of falling back to another sign-in.
 */
export function parseFolderFile(text: string): string {
  const { workspace, ...others } = parseFolderTree(text);
  if (typeof workspace !== "string" || !validName(workspace)) {
    throw new StoreError('.apigate in this folder must contain "workspace: <name>"');
  }
  const names = Object.keys(others);
  if (names.length > 0) {
    throw new StoreError(
      `.apigate in this folder may only name a workspace (found ${names.join(", ")})`,
    );
  }
  return workspace;
}
