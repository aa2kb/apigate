import type { ConfigPaths } from "./config-paths.ts";
import { formatStore } from "./format-store.ts";
import type { Store } from "./store.ts";

/** The file system calls that saving needs. They are passed in, so tests can run this against a temporary folder. */
type WriteFs = {
  chmodSync: (file: string, mode: number) => void;
  mkdirSync: (dir: string, options: { recursive: true; mode: number }) => unknown;
  renameSync: (from: string, to: string) => void;
  writeFileSync: (file: string, data: string, options: { mode: number }) => void;
};

/** Only the owner may read and write the file. */
const PRIVATE_FILE = 0o600;

/** Saves every workspace at once: file 600, written beside the file first so a crash never leaves half a file. */
export function writeStoreFile(paths: ConfigPaths, store: Store, fs: WriteFs): void {
  // A folder the CLI creates is 700. An existing folder (APIGATE_HOME may name a shared one) keeps its mode.
  fs.mkdirSync(paths.dir, { recursive: true, mode: 0o700 });
  const draft = `${paths.file}.${process.pid}.tmp`;
  fs.writeFileSync(draft, formatStore(store), { mode: PRIVATE_FILE });
  fs.chmodSync(draft, PRIVATE_FILE);
  fs.renameSync(draft, paths.file);
}
