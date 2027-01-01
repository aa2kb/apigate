// Project the editable artwork into the static docs, app data and standalone GitHub banners.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const readArtwork = (name: string): string => readFileSync(path.join(root, name), "utf8");
function exportArtwork(name: string, value: string): void {
  if (process.argv.includes("--check")) {
    if (readArtwork(name) !== value) throw new Error(`Stale logo export: ${name}`);
  } else writeFileSync(path.join(root, name), value);
}

function outline(master: string, id: string): string {
  const data = new RegExp(`<path id="${id}" d="([^"]+)"`).exec(master)?.[1];
  if (!data || !/^M[0-9 ,MLCHVSQAZ.-]+Z$/i.test(data)) throw new Error(`Invalid outline: ${id}`);
  return data;
}
/** Generate the artwork from its SVG master, or check all exports when called with --check. */
export function projectBrand(): void {
  const master = readArtwork("docs/public/apigate.svg");
  const gate = outline(master, "gate");
  const tile = outline(master, "tile");
  const wordmark = outline(master, "wordmark");
  exportArtwork("docs/lib/brand.json", `${JSON.stringify({ tile, gate, wordmark }, null, 2)}\n`);
  type Placement = { x: number; y: number; size: number };
  const symbol = ({ x, y, size }: Placement, bg: string, fg: string): string =>
    `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="-257.25 -257.25 1200.5 1200.5"><path fill="${bg}" d="${tile}"/><path fill="${fg}" fill-rule="evenodd" d="${gate}"/></svg>`;
  exportArtwork(
    "docs/public/gate.svg",
    `${symbol({ x: 0, y: 0, size: 512 }, "#0d162c", "#ffffff")
      .replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')
      .replace(
        "><path",
        "><style>@media (prefers-color-scheme: dark){path:first-of-type{fill:#fff}path:last-of-type{fill:#0d162c}}</style><path",
      )}\n`,
  );
  for (const theme of ["light", "dark"]) {
    const name = `.github/assets/flow-${theme}.svg`;
    const ink = theme === "light" ? "#0d162c" : "#fff";
    const paper = theme === "light" ? "#fff" : "#0d162c";
    const original = readArtwork(name);
    const banner = original
      .replace(
        /<g id="letters">.*?<\/g>/,
        `<g id="letters">${symbol({ x: 56, y: 85, size: 112 }, ink, paper)}<svg x="200" y="100.47" width="304" height="81.06" viewBox="0 0 990 264"><path fill="${ink}" fill-rule="evenodd" d="${wordmark}"/></svg></g>`,
      )
      .replace(
        /<g id="gateway">.*?<\/g>/,
        `<g id="gateway"><path d="M751 119H819L831 131V211H751L739 199V119Z" fill="${ink}"/><path d="M760 148H809M760 165H809M760 182H809" stroke="${paper}" stroke-width="5" stroke-linecap="round"/><circle cx="774" cy="148" r="7" fill="${paper}"/><circle cx="795" cy="165" r="7" fill="${paper}"/><circle cx="780" cy="182" r="7" fill="${paper}"/></g>`,
      );
    if (!banner.includes(gate) || !banner.includes(wordmark)) {
      throw new Error(`Missing artwork in ${name}`);
    }
    exportArtwork(name, banner);
  }
}
