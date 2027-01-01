import { SaxesParser } from "saxes";

import { badRequest } from "../lib/errors";
import { writeLog } from "../write-log";
import { sniffAvatar } from "./avatar-files";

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

/** Parse well-formed UTF-8 XML. Only allow static drawing primitives and local paint references. */
function isStaticSvg(bytes: Uint8Array): boolean {
  try {
    const parser = new SaxesParser({ xmlns: true });
    let depth = 0;
    let count = 0;
    const reject = () => {
      throw new Error("Invalid logo");
    };
    parser.on("doctype", reject);
    parser.on("processinginstruction", reject);
    parser.on("xmldecl", ({ encoding }) => {
      if (encoding && encoding.toLowerCase() !== "utf-8") reject();
    });
    parser.on("opentag", (tag) => {
      if (
        (!depth && tag.name !== "svg") ||
        tag.uri !== "http://www.w3.org/2000/svg" ||
        !elements.has(tag.name)
      ) {
        reject();
      }
      if (++depth > 64 || ++count > 10_000) reject();
      for (const { name, value } of Object.values(tag.attributes)) {
        if (name === "xmlns" && value === tag.uri) continue;
        if (name === "xmlns:xlink" && value === "http://www.w3.org/1999/xlink") continue;
        if (!attributes.has(name) || /[\\@<>]|\/\*|:\/\//.test(value)) reject();
        if (/url/i.test(value) && !/^url\(#[\w.-]+\)$/.test(value)) reject();
      }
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

export async function readLogo(request: Request) {
  const tooLarge = () => badRequest("Keep the logo under 512 KB.");
  if (Number(request.headers.get("content-length")) >= LOGO_LIMIT) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw badRequest("Choose a logo.");
  const buffer = new Uint8Array(LOGO_LIMIT);
  let length = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (length + value.length >= LOGO_LIMIT) {
      await reader.cancel();
      throw tooLarge();
    }
    buffer.set(value, length);
    length += value.length;
  }
  const bytes = buffer.subarray(0, length);
  const image = sniffAvatar(bytes);
  const data = new DataView(buffer.buffer);
  if (
    image === "png" &&
    length >= 45 &&
    data.getUint32(8) === 13 &&
    data.getUint32(12) === 0x49_48_44_52 &&
    data.getUint32(16) &&
    data.getUint32(20) &&
    data.getUint32(length - 8) === 0x49454e44
  ) {
    return { bytes, ext: "png" };
  }
  if (
    image === "webp" &&
    length >= 30 &&
    data.getUint32(4, true) + 8 === length &&
    [0x56_50_38_20, 0x5650384c, 0x56_50_38_58].includes(data.getUint32(12))
  ) {
    return { bytes, ext: "webp" };
  }
  if (!image && isStaticSvg(bytes)) return { bytes, ext: "svg" };
  throw badRequest(
    "Use a PNG, WebP or static SVG with outlined paths and no scripts, styles or external content.",
  );
}
