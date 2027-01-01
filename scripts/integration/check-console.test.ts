import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, it, onTestFinished } from "vitest";

const script = path.resolve(import.meta.dirname, "../check-console.ts");

function verify(folder: string): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [script, folder], { encoding: "utf8" });
  return { status: result.status, output: result.stdout + result.stderr };
}

function copyConsole(): string {
  const folder = mkdtempSync(path.join(tmpdir(), "console-build-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  cpSync(path.resolve(import.meta.dirname, "../../frontend"), folder, {
    recursive: true,
    filter: (file) => path.basename(file) !== "README.md",
  });
  return folder;
}

it("accepts the published five-file console", () => {
  expect(verify(copyConsole())).toStrictEqual({
    status: 0,
    output:
      "Compiled console passed: 5 files, no source maps, sourceMappingURL, hosted settings or embedded keys detected\n",
  });
});

it.each([
  ["config.json", "{}", "Non-default runtime configuration"],
  ["app.css", "/* comment */", "Incomplete console build"],
  ["app.js", "sourceMappingURL", "Unsafe output in app.js"],
  ["app.js", "/config.json", "Incomplete console build"],
  ["index.html", "\0", "Unsafe output in index.html"],
  ["NOTICES.txt", "", "Unsafe output in NOTICES.txt"],
  ["index.html", "/src/components/", "Unsafe output in index.html"],
  ["app.js.map", "{}", "Unexpected or missing console file (no source, archives or maps)"],
])("checks contents of %s (%s)", (file, data, reason) => {
  const folder = copyConsole();
  writeFileSync(path.join(folder, file), data);
  expect(verify(folder)).toStrictEqual({ status: 1, output: `${reason}\n` });
});

it("refuses links or nested directories", () => {
  const folder = copyConsole();
  const link = path.join(folder, "link");
  symlinkSync("config.json", link);
  expect(verify(folder)).toStrictEqual({ status: 1, output: "Flat files only\n" });
  rmSync(link);
  mkdirSync(link);
  expect(verify(folder)).toStrictEqual({ status: 1, output: "Flat files only\n" });
});

it("rejects a directory link even with a trailing slash", () => {
  const folder = copyConsole();
  const link = path.join(folder, "output");
  symlinkSync(".", link);
  expect(verify(`${link}/`)).toStrictEqual({ status: 1, output: "Flat files only\n" });
});
