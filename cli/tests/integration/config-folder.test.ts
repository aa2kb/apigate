import { expect, it } from "vitest";

import { configPaths } from "../../src/store/config-paths";
import { formatStore } from "../../src/store/format-store";
import { readStoreFile } from "../../src/store/read-store-file";
import { writeStoreFile } from "../../src/store/write-store-file";

const PATHS = configPaths({}, "/home/me");

function fakeDisk(files: ReadonlyMap<string, string>): Parameters<typeof readStoreFile>[1] {
  return {
    readFileSync: (file) => {
      const text = files.get(file);
      if (text === undefined) throw Object.assign(new Error("missing"), { code: "ENOENT" });
      return text;
    },
  };
}

it("uses ~/.apigate/config.yaml, APIGATE_HOME, and the older file for the carry-over", () => {
  expect(PATHS).toEqual({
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

it("reads the new file first, and the older login only while there is none", () => {
  const login = { url: "https://apigate.dev", token: "apt_old" };
  const files = new Map([[PATHS.legacy, JSON.stringify(login)]]);
  const disk = fakeDisk(files);
  expect(readStoreFile(PATHS, disk)).toEqual({
    defaultWorkspace: "default",
    workspaces: { default: login },
  });
  files.set(PATHS.file, "workspaces: {}\n");
  expect(readStoreFile(PATHS, disk)).toEqual({ workspaces: {} });
  files.set(PATHS.file, "workspaces:\n - x\n");
  expect(() => readStoreFile(PATHS, disk)).toThrow(`Cannot read ${PATHS.file}: line 2`);
  files.delete(PATHS.file);
  files.set(PATHS.legacy, "not json");
  expect(readStoreFile(PATHS, disk)).toEqual({ workspaces: {} });
});

it("writes the whole file privately through a temporary file, and never the older one", () => {
  const store = { defaultWorkspace: "acme", workspaces: { acme: { token: "apt_x" } } };
  const calls: string[] = [];
  const record = (...words: string[]): void => {
    calls.push(words.join(" ").replaceAll(/\.\d+\.tmp/g, ".tmp"));
  };
  writeStoreFile(PATHS, store, {
    chmodSync: (file, mode) => {
      record("chmod", file, mode.toString(8));
    },
    mkdirSync: (dir, { mode }) => {
      record("mkdir", dir, mode.toString(8));
    },
    renameSync: (from, to) => {
      record("rename", from, to);
    },
    writeFileSync: (file, data, { mode }) => {
      expect(data).toBe(formatStore(store));
      record("write", file, mode.toString(8));
    },
  });
  expect(calls).toEqual([
    "mkdir /home/me/.apigate 700",
    "write /home/me/.apigate/config.yaml.tmp 600",
    "chmod /home/me/.apigate/config.yaml.tmp 600",
    "rename /home/me/.apigate/config.yaml.tmp /home/me/.apigate/config.yaml",
  ]);
});
