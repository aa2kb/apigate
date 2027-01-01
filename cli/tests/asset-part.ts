/** Read a required asset path argument before passing it to a download command. */
export function assetPart(path: string, part: "owner" | "file"): string {
  const segments = path.split("/");
  const name = segments.at(part === "owner" ? -2 : -1);
  if (!name) throw new Error(`Missing asset ${part}`);
  return name;
}
