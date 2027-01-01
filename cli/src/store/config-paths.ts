import path from "node:path";

/** Where the CLI keeps its sign-ins. */
export type ConfigPaths = { dir: string; file: string; legacy: string };

/** An empty variable counts as not set. */
function folderFrom(variable: string | undefined, standard: string): string {
  return variable === undefined || variable === "" ? standard : variable;
}

/** `~/.apigate/config.yaml` (APIGATE_HOME moves the folder). The older single login stays where it was and is never changed. */
export function configPaths(
  env: Readonly<Record<string, string | undefined>>,
  home: string,
): ConfigPaths {
  const dir = folderFrom(env.APIGATE_HOME, path.join(home, ".apigate"));
  const legacyDir = folderFrom(env.XDG_CONFIG_HOME, path.join(home, ".config"));
  return {
    dir,
    file: path.join(dir, "config.yaml"),
    legacy: path.join(legacyDir, "apigate", "config.json"),
  };
}
