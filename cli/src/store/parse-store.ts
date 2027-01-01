import { parseTree } from "./parse-tree.ts";
import type { Tree } from "./parse-tree.ts";
import { StoreError } from "./store-error.ts";
import { CONFIG_FIELDS } from "./store.ts";
import type { Config, Store } from "./store.ts";
import { validName } from "./valid-name.ts";

type Value = Tree[string] | undefined;

function parseDefaultWorkspace(value: Value): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || !validName(value)) {
    throw new StoreError("default_workspace must be a workspace name");
  }
  return value;
}

function parseConfig(name: string, entry: Tree | string | null): Config {
  if (typeof entry === "string") {
    throw new StoreError(`workspace "${name}" must hold url, token, team or gateway_key`);
  }
  const config: Config = {};
  for (const [field, value] of Object.entries(entry ?? {})) {
    const property = CONFIG_FIELDS[field];
    if (!property || value === null) continue;
    if (typeof value !== "string") {
      throw new StoreError(`workspace "${name}": ${field} must be a text value`);
    }
    config[property] = value;
  }
  return config;
}

function parseWorkspaces(value: Value): Store["workspaces"] {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object") throw new StoreError("workspaces must be a list of names");
  return Object.fromEntries(
    Object.entries(value).map(([name, entry]) => {
      if (!validName(name)) throw new StoreError(`"${name}" is not a valid workspace name`);
      return [name, parseConfig(name, entry)];
    }),
  );
}

/** Reads `config.yaml`. Unknown keys are ignored so newer files still load. */
export function parseStore(text: string): Store {
  const tree = parseTree(text);
  const defaultWorkspace = parseDefaultWorkspace(tree.default_workspace);
  const workspaces = parseWorkspaces(tree.workspaces);
  return defaultWorkspace === undefined ? { workspaces } : { workspaces, defaultWorkspace };
}
