import type { Store } from "./store/store.ts";

type Awaitable<Value> = Promise<Value> | Value;

/** Everything the CLI reads and writes, so tests run the same code against the real app. */
export type Io = {
  fetch: typeof fetch;
  env: Record<string, string | undefined>;
  out: (text: string) => void;
  err: (text: string) => void;
  /** All saved workspaces (`~/.apigate/config.yaml`, or the older single login when that file does not exist yet). */
  readConfig: () => Awaitable<Store>;
  writeConfig: (store: Store) => Awaitable<void>;
  /** The current folder's `.apigate` file, when there is one. Only this folder is read, never its parents. */
  readFolderFile: () => Awaitable<string | undefined>;
  readFile: (path: string) => Awaitable<Uint8Array>;
  writeFile: (path: string, data: Uint8Array) => Awaitable<void>;
  readStdin: () => Promise<string>;
};
