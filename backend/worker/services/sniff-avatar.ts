import type { AvatarExt } from "./avatar-files";

const riff = "RIFF";
const webp = "WEBP";
const png = "\u0089PNG\r\n\u001A\n";
const jpeg = "\u00FF\u00D8\u00FF";

function startsWith(bytes: Uint8Array, signature: string, offset = 0): boolean {
  for (let index = 0; index < signature.length; index++) {
    if (bytes[offset + index] !== signature.codePointAt(index)) return false;
  }
  return true;
}

/** Recognize supported profile photos from the file signature, independent of client metadata. */
export function sniffAvatar(bytes: Uint8Array): AvatarExt | null {
  if (startsWith(bytes, riff) && startsWith(bytes, webp, 8)) return "webp";
  if (startsWith(bytes, png)) return "png";
  if (startsWith(bytes, jpeg)) return "jpg";
  return null;
}
