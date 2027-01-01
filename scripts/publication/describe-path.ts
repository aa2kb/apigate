function escapeByte(byte: number, quote: string): string {
  const character = String.fromCodePoint(byte);
  if (character === quote || character === "\\") return `\\${character}`;
  if (character === "\t") return String.raw`\t`;
  if (character === "\n") return String.raw`\n`;
  if (character === "\r") return String.raw`\r`;
  const lastPrintable = 126;
  if (byte >= 32 && byte <= lastPrintable) return character;
  return String.raw`\x${byte.toString(16).padStart(2, "0")}`;
}

/** Quote path bytes in diagnostics, including separators and non-printable bytes. */
export function describePath(bytes: Buffer): string {
  const quote = bytes.includes("'") && !bytes.includes('"') ? '"' : "'";
  const escaped = Array.from(bytes, (byte) => escapeByte(byte, quote)).join("");
  return `b${quote}${escaped}${quote}`;
}
