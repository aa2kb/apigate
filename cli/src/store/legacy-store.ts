import { CONFIG_FIELDS, LEGACY_WORKSPACE } from "./store.ts";
import type { Config, Store } from "./store.ts";

/** The older `~/.config/apigate/config.json` single login, as the store it becomes (nothing when it held nothing). */
export function legacyStore(legacy: unknown): Store {
  if (typeof legacy !== "object" || legacy === null) return { workspaces: {} };
  const config: Config = {};
  for (const property of Object.values(CONFIG_FIELDS)) {
    const value: unknown = Reflect.get(legacy, property);
    if (typeof value === "string" && value !== "") config[property] = value;
  }
  if (Object.keys(config).length === 0) return { workspaces: {} };
  return { defaultWorkspace: LEGACY_WORKSPACE, workspaces: { [LEGACY_WORKSPACE]: config } };
}
