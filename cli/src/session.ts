import type { Flags } from "./flags.ts";
import type { Io } from "./io.ts";
import { selectWorkspace } from "./select-workspace.ts";
import type { Selection } from "./select-workspace.ts";
import { LEGACY_WORKSPACE } from "./store/store.ts";
import type { Config, Store } from "./store/store.ts";
import { unknownWorkspace } from "./unknown-workspace.ts";

/** A command line before its command is known: the words that lead it and the flags after them. */
export type CommandLine = {
  readonly argv: readonly string[];
  readonly flags: Flags;
  readonly words: readonly string[];
};

/** A command line with the saved workspace it works on. */
export type Session = CommandLine & {
  readonly io: Io;
  /** The user named the workspace, so nothing may act on another server or team. */
  readonly isExplicit: boolean;
  readonly name: string;
  readonly save: (config: Config) => Promise<void>;
  readonly saved: Config;
  readonly selection: Selection | undefined;
  readonly store: Store;
};

function mayBeMissing([command]: readonly string[], selection: Selection): boolean {
  return command === "login" || (command === "workspaces" && selection.source === "default");
}

function withWorkspace(store: Store, name: string, config: Config): Store {
  const next = { ...store, workspaces: { ...store.workspaces, [name]: config } };
  return store.defaultWorkspace ? next : { ...next, defaultWorkspace: name };
}

/** Reads the saved sign-ins and picks the workspace. Nothing is sent before a named workspace is known to exist. */
export async function openSession(line: CommandLine, io: Io): Promise<Session> {
  const store = await io.readConfig();
  const selection = await selectWorkspace({ flags: line.flags, io, store });
  if (selection && !store.workspaces[selection.name] && !mayBeMissing(line.words, selection)) {
    throw unknownWorkspace(store, selection.name);
  }
  const name = selection?.name ?? LEGACY_WORKSPACE;
  return {
    ...line,
    io,
    isExplicit: selection !== undefined && selection.source !== "default",
    name,
    save: async (config) => {
      await io.writeConfig(withWorkspace(store, name, config));
    },
    saved: store.workspaces[name] ?? {},
    selection,
    store,
  };
}
