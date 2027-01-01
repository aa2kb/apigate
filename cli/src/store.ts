/**
 * Saved CLI sign-ins: one private file, `~/.apigate/config.yaml`, with every workspace by name (docs/content/cli/workspaces.mdx).
 * A workspace is one saved server, personal API token, default team and gateway key. This module reads and writes the
 * file's small YAML subset (block mappings of string values) without dependencies, so the CLI stays one file.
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

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const FIELDS: Record<string, keyof Config> = {
  url: "url",
  token: "token",
  team: "team",
  gateway_key: "gatewayKey",
};

export class StoreError extends Error {}

/** Workspace names: letters, digits, dot, dash and underscore, starting with a letter or digit, up to 64 characters. */
export function validName(name: string): boolean {
  return NAME.test(name);
}

type Tree = { [key: string]: Tree | string | null };

function quotedValue(text: string, line: number): string {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new StoreError(`line ${line}: unreadable value`);
  }
  if (typeof value !== "string") throw new StoreError(`line ${line}: unreadable value`);
  return value;
}

function scalar(text: string, line: number): string | null {
  const fail = (): StoreError => new StoreError(`line ${line}: unreadable value`);
  let value: string;
  let rest: string;
  if (text.startsWith('"')) {
    const m = /^"(?:[^"\\]|\\.)*"/.exec(text);
    if (!m) throw fail();
    value = quotedValue(m[0], line);
    rest = text.slice(m[0].length);
  } else if (text.startsWith("'")) {
    const m = /^'(?:[^']|'')*'/.exec(text);
    if (!m) throw fail();
    value = m[0].slice(1, -1).replaceAll("''", "'");
    rest = text.slice(m[0].length);
  } else {
    const hash = text.search(/\s#/);
    const plain = (hash >= 0 ? text.slice(0, hash) : text).trim();
    if (plain === "" || plain === "~" || plain === "null") return null;
    if (/^[[{&*!|>%@`]/.test(plain)) throw fail();
    return plain;
  }
  if (rest.trim() !== "" && !/^\s+#/.test(rest)) throw fail();
  return value;
}

function key(text: string, line: number): string {
  if (text.startsWith('"') || text.startsWith("'")) {
    const v = scalar(text, line);
    if (v === null) throw new StoreError(`line ${line}: empty name`);
    return v;
  }
  return text.trim();
}

/** Parses block mappings whose leaves are strings. Anything else (lists, tabs, odd indentation) is an error. */
function parseTree(text: string): Tree {
  const root: Tree = {};
  const top: { indent: number; childIndent?: number; node: Tree } = { indent: -1, node: root };
  const stack = [top];
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  lines.forEach((raw, i) => {
    const n = i + 1;
    if (/^\s*(#.*)?$/.test(raw)) return;
    const indent = raw.length - raw.trimStart().length;
    if (/^ *\t/.test(raw)) throw new StoreError(`line ${n}: use spaces, not tabs, to indent`);
    const body = raw.trimStart();
    const m = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s:#"'-][^:#]*?)\s*:(?:\s+(.*))?$/.exec(body);
    if (!m) throw new StoreError(`line ${n}: expected "name: value"`);
    while (stack.length > 1 && (stack.at(-1)?.indent ?? -1) >= indent) stack.pop();
    const parent = stack.at(-1) ?? top;
    if (parent.childIndent === undefined) parent.childIndent = indent;
    else if (parent.childIndent !== indent) {
      throw new StoreError(`line ${n}: unexpected indentation`);
    }
    const name = key(m[1] ?? "", n);
    if (Object.hasOwn(parent.node, name)) {
      throw new StoreError(`line ${n}: "${name}" appears twice`);
    }
    const rest = (m[2] ?? "").trim();
    if (rest === "" || rest.startsWith("#")) {
      const child: Tree = {};
      parent.node[name] = child;
      stack.push({ indent, node: child });
    } else if (/^\{\s*\}(\s+#.*)?$/.test(rest)) parent.node[name] = {};
    else parent.node[name] = scalar(rest, n);
  });
  return root;
}

/** Reads `config.yaml`. Unknown keys are ignored so newer files still load. */
export function parseStore(text: string): Store {
  const tree = parseTree(text);
  const store: Store = { workspaces: {} };
  const def = tree.default_workspace;
  if (def !== undefined && def !== null) {
    if (typeof def !== "string" || !validName(def)) {
      throw new StoreError("default_workspace must be a workspace name");
    }
    store.defaultWorkspace = def;
  }
  const list = tree.workspaces;
  if (list !== undefined && list !== null) {
    if (typeof list !== "object") throw new StoreError("workspaces must be a list of names");
    for (const [name, entry] of Object.entries(list)) {
      if (!validName(name)) throw new StoreError(`"${name}" is not a valid workspace name`);
      const config: Config = {};
      if (entry !== null && typeof entry !== "object") {
        throw new StoreError(`workspace "${name}" must hold url, token, team or gateway_key`);
      }
      for (const [field, value] of Object.entries(entry ?? {})) {
        const prop = FIELDS[field];
        if (!prop || value === null) continue;
        if (typeof value !== "string") {
          throw new StoreError(`workspace "${name}": ${field} must be a text value`);
        }
        config[prop] = value;
      }
      store.workspaces[name] = config;
    }
  }
  return store;
}

/** Writes `config.yaml`. Values are double-quoted, so tokens never need escaping rules of their own. */
export function formatStore(store: Store): string {
  const lines = [
    "# APIGate CLI sign-ins (https://apigate.dev/docs/cli/workspaces). Private: keep this file mode 600.",
  ];
  if (store.defaultWorkspace) lines.push(`default_workspace: ${store.defaultWorkspace}`);
  const names = Object.keys(store.workspaces).sort();
  if (names.length === 0) lines.push("workspaces: {}");
  else lines.push("workspaces:");
  for (const name of names) {
    if (!validName(name)) throw new StoreError(`"${name}" is not a valid workspace name`);
    const config = store.workspaces[name] ?? {};
    const fields = Object.entries(FIELDS).filter(
      ([, field]) => typeof config[field] === "string" && config[field] !== "",
    );
    if (fields.length === 0) {
      lines.push(`  ${name}: {}`);
      continue;
    }
    lines.push(`  ${name}:`);
    for (const [yamlKey, field] of fields) {
      lines.push(`    ${yamlKey}: ${JSON.stringify(config[field])}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

/** The older `~/.config/apigate/config.json` single login, as the store it becomes (nothing when it held nothing). */
export function fromLegacy(legacy: unknown): Store {
  if (typeof legacy !== "object" || legacy === null) return { workspaces: {} };
  const config: Config = {};
  for (const f of Object.values(FIELDS)) {
    const value: unknown = Reflect.get(legacy, f);
    if (typeof value === "string" && value) config[f] = value;
  }
  if (Object.keys(config).length === 0) return { workspaces: {} };
  return { defaultWorkspace: LEGACY_WORKSPACE, workspaces: { [LEGACY_WORKSPACE]: config } };
}

/**
 * A folder's `.apigate` file: `workspace: <name>` and nothing secret. Returns the name, or throws when the file is not
 * that shape, so a broken file stops the command instead of falling back to another sign-in.
 */
export function parseFolderFile(text: string): string {
  let tree: Tree;
  try {
    tree = parseTree(text);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    throw new StoreError(`.apigate in this folder: ${error.message}`);
  }
  const name = tree.workspace;
  if (typeof name !== "string" || !validName(name)) {
    throw new StoreError('.apigate in this folder must contain "workspace: <name>"');
  }
  const other = Object.keys(tree).filter((k) => k !== "workspace");
  if (other.length > 0) {
    throw new StoreError(
      `.apigate in this folder may only name a workspace (found ${other.join(", ")})`,
    );
  }
  return name;
}

/** First characters of a secret, for lists. */
export function mask(secret: string | undefined): string | null {
  return secret ? `${secret.slice(0, 8)}…` : null;
}
