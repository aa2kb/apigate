import { request, TEST_ORIGIN } from "../../backend/worker/test/request";
import type { Io } from "../src/io";
import { runCli } from "../src/run";
import type { Config, Store } from "../src/store/store";
import { CliResult } from "./cli-result";
import { pickEntry } from "./pick-entry";

type Setup = {
  readonly env?: Readonly<Record<string, string>>;
  readonly files?: Readonly<Record<string, Uint8Array>>;
  readonly folder?: string;
  readonly input?: string;
};

/** The CLI wired to the real app: the same code path as production, no network. */
export class TestCli {
  /** The text of the current folder's `.apigate` file. */
  folder: string | undefined;
  /** How many requests it sent so far. */
  requests = 0;
  store: Store = { workspaces: {} };
  readonly written: Record<string, Uint8Array> = {};
  readonly #setup: Setup;

  constructor(setup: Setup = {}) {
    this.#setup = setup;
    this.folder = setup.folder;
  }

  /** The saved sign-in of the default workspace. */
  get config(): Config {
    return this.store.workspaces[this.store.defaultWorkspace ?? "default"] ?? {};
  }

  saved(workspace: string): Config {
    return pickEntry(this.store.workspaces, workspace);
  }

  async run(...argv: string[]): Promise<CliResult> {
    const out: string[] = [];
    const err: string[] = [];
    const code = await runCli(argv, {
      ...this.#files(),
      env: { APIGATE_URL: TEST_ORIGIN, ...this.#setup.env },
      err: (text) => void err.push(text),
      fetch: async (input, init) =>
        this.#send(new URL(input instanceof Request ? input.url : input), init),
      out: (text) => void out.push(text),
    });
    return new CliResult(code, out.join(""), err.join(""));
  }

  async #send({ pathname, search }: URL, init: RequestInit = {}): Promise<Response> {
    this.requests++;
    const { body = null, headers = {}, method = "GET" } = init;
    return request(`${pathname}${search}`, { body, headers, method });
  }

  #files(): Omit<Io, "env" | "err" | "fetch" | "out"> {
    const { files = {}, input = "" } = this.#setup;
    return {
      readConfig: () => this.store,
      readFile: (file) => pickEntry(files, file),
      readFolderFile: () => this.folder,
      readStdin: () => Promise.resolve(input),
      writeConfig: (store) => {
        this.store = store;
      },
      writeFile: (file, data) => {
        this.written[file] = data;
      },
    };
  }
}
