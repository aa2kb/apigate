import { describe, expect, it } from "vitest";

import { configPaths, readStoreFile, writeStoreFile } from "../src/files";
import { formatStore, fromLegacy, mask, parseFolderFile, parseStore } from "../src/store";
import type { Store } from "../src/store";

const store: Store = {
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

describe("config.yaml", () => {
  it("round-trips every workspace, with secrets that need quoting", () => {
    const text = formatStore(store);
    expect(text).toContain(
      'default_workspace: acme\nworkspaces:\n  acme:\n    url: "https://apigate.dev"',
    );
    expect(text).toContain('    gateway_key: "gk_123"');
    expect(text).toContain("  empty: {}");
    expect(parseStore(text)).toEqual(store);
    expect(parseStore(formatStore({ workspaces: {} }))).toEqual({ workspaces: {} });
  });

  it("reads hand-edited files: plain and single-quoted values, comments, unknown keys", () => {
    const text = [
      "# mine",
      "default_workspace: 'acme' # comment",
      "editor: vim",
      "workspaces:",
      "",
      "    acme:",
      "        url: https://apigate.dev",
      "        token: apt_x # trailing",
      "        note: kept out",
      "    two:",
      "        team: 'it''s'",
      "        token: ~",
    ].join("\n");
    expect(parseStore(text)).toEqual({
      defaultWorkspace: "acme",
      workspaces: { acme: { url: "https://apigate.dev", token: "apt_x" }, two: { team: "it's" } },
    });
  });

  it("refuses files it cannot read exactly, naming the line", () => {
    expect(() => parseStore("workspaces:\n  acme:\n    url: x\n      token: y\n")).toThrow(
      "line 4",
    );
    expect(() => parseStore("workspaces:\n  - acme\n")).toThrow("line 2");
    expect(() => parseStore("workspaces:\n\tacme: {}\n")).toThrow("tabs");
    expect(() => parseStore("workspaces:\n  acme: {}\n  acme: {}\n")).toThrow("twice");
    expect(() => parseStore("workspaces:\n  acme:\n    token: [a]\n")).toThrow("line 3");
    expect(() => parseStore('workspaces:\n  acme:\n    token: "open\n')).toThrow("line 3");
    expect(() => parseStore("workspaces:\n  ../x: {}\n")).toThrow("not a valid workspace name");
    expect(() => parseStore("default_workspace: a b\n")).toThrow("default_workspace");
    expect(() => parseStore("workspaces:\n  acme:\n    token:\n      deep: x\n")).toThrow(
      "text value",
    );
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
    expect(fromLegacy({ url: "https://apigate.dev", token: "apt_x", team: "tm_1" })).toEqual({
      defaultWorkspace: "default",
      workspaces: { default: { url: "https://apigate.dev", token: "apt_x", team: "tm_1" } },
    });
    expect(fromLegacy({})).toEqual({ workspaces: {} });
    expect(mask("apt_abcdefghijk")).toBe("apt_abcd…");
    expect(mask(undefined)).toBeNull();
  });
});

describe("config files", () => {
  const paths = configPaths({}, "/home/me");
  const enoent = () => Object.assign(new Error("missing"), { code: "ENOENT" });

  it("uses ~/.apigate/config.yaml, APIGATE_HOME, and the older file for the carry-over", () => {
    expect(paths).toEqual({
      dir: "/home/me/.apigate",
      file: "/home/me/.apigate/config.yaml",
      legacy: "/home/me/.config/apigate/config.json",
    });
    expect(configPaths({ APIGATE_HOME: "/srv/a", XDG_CONFIG_HOME: "/x" }, "/home/me")).toEqual({
      dir: "/srv/a",
      file: "/srv/a/config.yaml",
      legacy: "/x/apigate/config.json",
    });
  });

  it("reads the new file first, the older login only while there is none, and never writes the older file", () => {
    const files: Record<string, string> = {
      [paths.legacy]: JSON.stringify({ url: "https://apigate.dev", token: "apt_old" }),
    };
    const fs = {
      readFileSync: (f: string) => {
        const text = files[f];
        if (text === undefined) throw enoent();
        return text;
      },
    };
    expect(readStoreFile(paths, fs)).toEqual({
      defaultWorkspace: "default",
      workspaces: { default: { url: "https://apigate.dev", token: "apt_old" } },
    });
    files[paths.file] = "workspaces: {}\n";
    expect(readStoreFile(paths, fs)).toEqual({ workspaces: {} });
    files[paths.file] = "workspaces:\n - x\n";
    expect(() => readStoreFile(paths, fs)).toThrow(`Cannot read ${paths.file}: line 2`);
    delete files[paths.file];
    files[paths.legacy] = "not json";
    expect(readStoreFile(paths, fs)).toEqual({ workspaces: {} });
  });

  it("writes the whole file privately through a temporary file", () => {
    const calls: string[] = [];
    writeStoreFile(paths, store, {
      mkdirSync: (d, o) => calls.push(`mkdir ${d} ${o.mode.toString(8)}`),
      writeFileSync: (f, data, o) =>
        calls.push(
          `write ${f.replace(/\.\d+\.tmp$/, ".tmp")} ${o.mode.toString(8)} ${data === formatStore(store)}`,
        ),
      chmodSync: (f, m) => calls.push(`chmod ${f.replace(/\.\d+\.tmp$/, ".tmp")} ${m.toString(8)}`),
      renameSync: (a, b) => calls.push(`rename ${a.replace(/\.\d+\.tmp$/, ".tmp")} ${b}`),
    });
    expect(calls).toEqual([
      "mkdir /home/me/.apigate 700",
      "write /home/me/.apigate/config.yaml.tmp 600 true",
      "chmod /home/me/.apigate/config.yaml.tmp 600",
      "rename /home/me/.apigate/config.yaml.tmp /home/me/.apigate/config.yaml",
    ]);
  });
});
