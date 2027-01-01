import { expect, it } from "vitest";

import { formatStore } from "../../src/store/format-store";
import { legacyStore } from "../../src/store/legacy-store";
import { maskSecret } from "../../src/store/mask-secret";
import { parseFolderFile } from "../../src/store/parse-folder-file";
import { parseStore } from "../../src/store/parse-store";
import type { Store } from "../../src/store/store";

const STORE: Store = {
  defaultWorkspace: "acme",
  workspaces: {
    acme: {
      url: "https://apigate.dev",
      token: "apt_abc\"def'#x",
      team: "tm_aaaaaaaaaaaaaaaa",
      gatewayKey: "gk_123",
    },
    "beta.dev_2": { url: "http://localhost:5173" },
    empty: {},
  },
};
const HAND_EDITED = `# mine
default_workspace: 'acme' # comment
editor: vim
workspaces:

    acme:
        url: https://apigate.dev
        token: apt_x # trailing
        note: kept out
    two:
        team: 'it''s'
        token: ~`;
const UNREADABLE = [
  ["workspaces:\n  acme:\n    url: x\n      token: y\n", "line 4"],
  ["workspaces:\n  - acme\n", "line 2"],
  ["workspaces:\n\tacme: {}\n", "tabs"],
  ["workspaces:\n  acme: {}\n  acme: {}\n", "twice"],
  ["workspaces:\n  acme:\n    token: [a]\n", "line 3"],
  ['workspaces:\n  acme:\n    token: "open\n', "line 3"],
  ["workspaces:\n  ../x: {}\n", "not a valid workspace name"],
  ["default_workspace: a b\n", "default_workspace"],
  ["workspaces:\n  acme:\n    token:\n      deep: x\n", "text value"],
] as const;

it("round-trips every workspace, with secrets that need quoting", () => {
  const text = formatStore(STORE);
  expect(text).toContain(
    'default_workspace: acme\nworkspaces:\n  acme:\n    url: "https://apigate.dev"',
  );
  expect(text).toContain('    gateway_key: "gk_123"');
  expect(text).toContain("  empty: {}");
  expect(parseStore(text)).toEqual(STORE);
  expect(parseStore(formatStore({ workspaces: {} }))).toEqual({ workspaces: {} });
});

it("reads hand-edited files: plain and single-quoted values, comments, unknown keys", () => {
  expect(parseStore(HAND_EDITED)).toEqual({
    defaultWorkspace: "acme",
    workspaces: { acme: { url: "https://apigate.dev", token: "apt_x" }, two: { team: "it's" } },
  });
});

it.each(UNREADABLE)("refuses %j, naming the problem: %s", (text, problem) => {
  expect(() => parseStore(text)).toThrow(problem);
});

it("reads a folder's .apigate file, which may only name a workspace", () => {
  expect(parseFolderFile("workspace: acme\n")).toBe("acme");
  expect(parseFolderFile('# billing scripts\nworkspace: "acme"\n')).toBe("acme");
  expect(() => parseFolderFile("")).toThrow("must contain");
  expect(() => parseFolderFile("workspace: acme\nurl: https://x\n")).toThrow(
    "may only name a workspace",
  );
});

it('carries the older single login over as the workspace "default"', () => {
  const login = { url: "https://apigate.dev", token: "apt_x", team: "tm_1" };
  expect(legacyStore(login)).toEqual({
    defaultWorkspace: "default",
    workspaces: { default: login },
  });
  expect(legacyStore({})).toEqual({ workspaces: {} });
});

it("shows only the start of a secret", () => {
  const noSecret = undefined;
  expect(maskSecret("apt_abcdefghijk")).toBe("apt_abcd…");
  expect(maskSecret(noSecret)).toBeNull();
});
