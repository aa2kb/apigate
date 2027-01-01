import { StoreError } from "./store-error.ts";
import { CONFIG_FIELDS } from "./store.ts";
import type { Config, Store } from "./store.ts";
import { validName } from "./valid-name.ts";

const HEADER =
  "# APIGate CLI sign-ins (https://apigate.dev/docs/cli/workspaces). Private: keep this file mode 600.";

function formatWorkspace(name: string, config: Config): string[] {
  if (!validName(name)) throw new StoreError(`"${name}" is not a valid workspace name`);
  const values = Object.entries(CONFIG_FIELDS).flatMap(([key, property]) => {
    const value = config[property];
    return typeof value === "string" && value !== ""
      ? [`    ${key}: ${JSON.stringify(value)}`]
      : [];
  });
  return values.length === 0 ? [`  ${name}: {}`] : [`  ${name}:`, ...values];
}

/** Writes `config.yaml`. Values are double-quoted, so tokens never need escaping rules of their own. */
export function formatStore(store: Store): string {
  const names = Object.keys(store.workspaces).toSorted();
  const lines = [
    HEADER,
    ...(store.defaultWorkspace ? [`default_workspace: ${store.defaultWorkspace}`] : []),
    names.length === 0 ? "workspaces: {}" : "workspaces:",
    ...names.flatMap((name) => formatWorkspace(name, store.workspaces[name] ?? {})),
  ];
  return `${lines.join("\n")}\n`;
}
