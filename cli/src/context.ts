import type { Flags } from "./flags.ts";
import type { Io } from "./io.ts";
import type { Config } from "./store/store.ts";

/** What every command that talks to a server needs. */
export type Context = {
  readonly base: string;
  readonly config: Config;
  readonly flags: Flags;
  readonly io: Io;
  readonly save: (config: Config) => Promise<void>;
};
