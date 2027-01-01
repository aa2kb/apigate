/** Bundle files worth shipping: the ESM entry and its lazy chunks, never source maps. */
export function isShippedBundleFile(relativePath: string): boolean {
  return (
    relativePath.endsWith(".js") &&
    (relativePath === "standalone.esm.js" || relativePath.startsWith("chunks/"))
  );
}
