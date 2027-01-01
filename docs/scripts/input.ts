import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

/** MDX is executable. Only a trusted build may select an external, reviewed content directory. */
export function prepareDocs(site: string, input: string | undefined): void {
  const external = input !== undefined;
  if (external && !path.isAbsolute(input)) {
    throw new Error("APIGATE_DOCS_DIR must be an absolute path");
  }
  const root = input ?? path.join(site, "content");
  const output = path.join(site, "generated");
  const marker = path.join(output, ".docs-mode");
  const mode = external ? "external" : "standalone";
  if (
    existsSync(output) &&
    (lstatSync(output).isSymbolicLink() ||
      !existsSync(marker) ||
      readFileSync(marker, "utf8") !== mode)
  ) {
    throw new Error("Use a clean checkout for each documentation source");
  }
  if (!lstatSync(root).isDirectory() || realpathSync(root) === realpathSync(site)) {
    throw new Error("Invalid documentation input");
  }
  const docs = new Map<string, Buffer>();
  function read(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      const key = path.relative(root, file).split(path.sep).join("/");
      if (entry.isDirectory() && (key === "cli" || key === "guides")) read(file);
      else if (
        entry.isFile() &&
        /^(?:(?:cli|guides)\/)?(?:[a-z0-9-]+\.mdx|meta\.json)$/.test(key)
      ) {
        docs.set(key, readFileSync(file));
      } else {
        throw new Error(
          "Unexpected documentation input. Supply source pages and navigation metadata only.",
        );
      }
    }
  }
  read(root);
  for (const f of [
    "index.mdx",
    "cli/index.mdx",
    "guides/index.mdx",
    "cli/authentication.mdx",
    "guides/users.mdx",
    "guides/path-groups.mdx",
    "guides/gateway-keys.mdx",
  ]) {
    if (!docs.has(f)) throw new Error(`Missing required documentation input ${f}`);
  }
  mkdirSync(output, { recursive: true });
  if (!existsSync(marker)) writeFileSync(marker, mode, { flag: "wx" });
  const target = path.join(output, "docs");
  rmSync(target, { recursive: true, force: true });
  for (const [key, bytes] of docs) {
    const dest = path.join(target, key);
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
  }
}
