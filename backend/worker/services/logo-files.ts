import type { SaxesTagNS } from "saxes";
import { SaxesParser } from "saxes";

import { badRequest } from "../lib/errors";
import type { HttpError } from "../lib/errors";
import { writeLog } from "../write-log";
import { sniffAvatar } from "./sniff-avatar";

export const LOGO_LIMIT = 512 * 1024;
const elements: ReadonlySet<string> = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "ellipse",
  "rect",
  "line",
  "polyline",
  "polygon",
  "title",
  "desc",
  "defs",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
  "mask",
  "text",
  "tspan",
]);
const attributes: ReadonlySet<string> = new Set(
  `id viewBox width height version preserveAspectRatio x y x1 y1 x2 y2 cx cy r rx ry
  fx fy d points transform opacity fill fill-rule fill-opacity stroke stroke-width stroke-linejoin stroke-linecap
  stroke-miterlimit stroke-dasharray stroke-dashoffset stroke-opacity vector-effect clip-rule clip-path clipPathUnits
  mask maskUnits maskContentUnits offset stop-color stop-opacity gradientUnits gradientTransform spreadMethod
  text-anchor font-family font-size font-weight role aria-label aria-hidden focusable`.split(/\s+/),
);

const maxElements = 10_000;
function reject(): never {
  throw new Error("Invalid logo");
}
function checkAttributes(tag: SaxesTagNS): void {
  for (const { name, value } of Object.values(tag.attributes)) {
    if (name === "xmlns" && value === tag.uri) continue;
    if (name === "xmlns:xlink" && value === "http://www.w3.org/1999/xlink") continue;
    if (!attributes.has(name) || /[\\@<>]|\/\*|:\/\//.test(value)) reject();
    if (/url/i.test(value) && !/^url\(#[\w.-]+\)$/.test(value)) reject();
  }
}

/** Parse well-formed UTF-8 XML. Only allow static drawing primitives and local paint references. */
function isStaticSvg(bytes: Uint8Array): boolean {
  try {
    const parser = new SaxesParser({ xmlns: true });
    let depth = 0;
    let count = 0;

    parser.on("doctype", reject);
    parser.on("processinginstruction", reject);
    parser.on("xmldecl", ({ encoding }) => {
      if (encoding && !/^utf-8$/iu.test(encoding)) reject();
    });
    parser.on("opentag", (tag) => {
      if (
        (!depth && tag.name !== "svg") ||
        tag.uri !== "http://www.w3.org/2000/svg" ||
        !elements.has(tag.name)
      ) {
        reject();
      }
      if (++depth > 64 || ++count > maxElements) reject();
      checkAttributes(tag);
    });
    parser.on("closetag", () => {
      depth--;
    });
    parser.write(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes)).close();
    return count > 0;
  } catch (error) {
    writeLog({ level: "info", operation: "logo.refused", error });
    return false;
  }
}

type Logo = { bytes: Uint8Array<ArrayBuffer>; ext: "svg" | "webp" | "png" };
function tooLarge(): HttpError {
  return badRequest("Keep the logo under 512 KB.");
}

async function readBytes(request: Request): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(request.headers.get("content-length")) >= LOGO_LIMIT) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw badRequest("Choose a logo.");
  const buffer = new Uint8Array(LOGO_LIMIT);
  let length = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    const value: unknown = chunk.value;
    if (!(value instanceof Uint8Array)) throw badRequest("Choose a logo.");
    if (length + value.length >= LOGO_LIMIT) {
      await reader.cancel();
      throw tooLarge();
    }
    buffer.set(value, length);
    length += value.length;
  }
  return buffer.subarray(0, length);
}

const pngSize = 45;
const headerLength = 13;
const pngHeader = "IHDR";
const pngEnd = "IEND";
const heightOffset = 20;
const webpSize = 30;
const webpHeaders: ReadonlySet<string> = new Set(["VP8 ", "VP8L", "VP8X"]);

function chunkName(data: DataView, offset: number): string {
  return String.fromCodePoint(
    data.getUint8(offset),
    data.getUint8(offset + 1),
    data.getUint8(offset + 2),
    data.getUint8(offset + 3),
  );
}

function hasPngDimensions(data: DataView): boolean {
  return (
    data.byteLength >= pngSize &&
    data.getUint32(8) === headerLength &&
    chunkName(data, 12) === pngHeader &&
    data.getUint32(16) !== 0 &&
    data.getUint32(heightOffset) !== 0 &&
    chunkName(data, data.byteLength - 8) === pngEnd
  );
}

function isWebp(data: DataView): boolean {
  return (
    data.byteLength >= webpSize &&
    data.getUint32(4, true) + 8 === data.byteLength &&
    webpHeaders.has(chunkName(data, 12))
  );
}

/** Limit the incoming logo bytes and validate the format before storage. */
export async function readLogo(request: Request): Promise<Logo> {
  const bytes = await readBytes(request);
  const image = sniffAvatar(bytes);
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (image === "png" && hasPngDimensions(data)) return { bytes, ext: "png" };
  if (image === "webp" && isWebp(data)) return { bytes, ext: "webp" };
  if (!image && isStaticSvg(bytes)) return { bytes, ext: "svg" };
  throw badRequest(
    "Use a PNG, WebP or static SVG with outlined paths and no scripts, styles or external content.",
  );
}
