/**
 * Saved CLI sign-ins: one private file, `~/.apigate/config.yaml`, with every workspace by name (docs/content/cli/workspaces.mdx).
 * A workspace is one saved server, personal API token, default team and gateway key. The modules in this folder read and
 * write the file's small YAML subset (block mappings of string values) without dependencies, so the CLI stays one file.
 */

/** One saved sign-in. */
export type Config = {
  url?: string;
  token?: string | undefined;
  team?: string;
  gatewayKey?: string;
};

/** Everything in `config.yaml`. */
export type Store = { defaultWorkspace?: string; workspaces: Record<string, Config> };

/** The workspace that holds a sign-in carried over from the older single-login file. */
export const LEGACY_WORKSPACE = "default";

/** The name of each saved value in the file, in the order they are written. */
export const CONFIG_FIELDS: Readonly<Record<string, keyof Config>> = {
  url: "url",
  token: "token",
  team: "team",
  gateway_key: "gatewayKey",
};
