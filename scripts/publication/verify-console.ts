const expectedNames: readonly string[] = [
  "index.html",
  "app.js",
  "app.css",
  "config.json",
  "NOTICES.txt",
];
const minimumScriptBytes = 100_000;
const unsafeOutput =
  /sourceMappingURL|sourceURL=|sourcesContent|\/Users\/amin|apigate\.dev|(?:pk|sk)_(?:live|test)_[a-z0-9_-]{12,}|-----BEGIN [\w ]*PRIVATE KEY|(?:github_pat_|gh[pousr]_)[a-z0-9_]{20,}|\/src\/components\/|\.tsx\b/iu;

function isEntryPage(page: Buffer): boolean {
  return page.includes('"/app.js"') && page.includes('"/app.css"') && !page.includes("<!--");
}

function isComplete(files: ReadonlyMap<string, Buffer>): boolean {
  const page = files.get("index.html");
  const script = files.get("app.js");
  const style = files.get("app.css");
  const notices = files.get("NOTICES.txt");
  if (!page || !script || !style || !notices) return false;
  if (!isEntryPage(page)) return false;
  if (style.includes("/*") || !notices.includes("APIGate console")) return false;
  return script.includes("/config.json") && script.length >= minimumScriptBytes;
}

/** Validate exactly the five publishable files from a build or the staged index. */
export function verifyConsole(files: ReadonlyMap<string, Buffer>): void {
  if (files.size !== expectedNames.length || !expectedNames.every((name) => files.has(name))) {
    throw new Error("Unexpected or missing console file (no source, archives or maps)");
  }
  const settings = files
    .get("config.json")
    ?.toString("latin1")
    .replaceAll(/^[ \t\n\r\v\f]+|[ \t\n\r\v\f]+$/gu, "");
  if (settings !== '{"apiOrigin":"","clerkPublishableKey":""}') {
    throw new Error("Non-default runtime configuration");
  }
  for (const [name, bytes] of files) {
    if (bytes.length === 0 || bytes.includes(0) || unsafeOutput.test(bytes.toString("latin1"))) {
      throw new Error(`Unsafe output in ${name}`);
    }
  }
  if (!isComplete(files)) throw new Error("Incomplete console build");
  console.log(
    "Compiled console passed: 5 files, no source maps, sourceMappingURL, hosted settings or embedded keys detected",
  );
}
