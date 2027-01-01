// Project the editable artwork into the static docs, app data and standalone GitHub banners.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (name) => readFileSync(path.join(root, name), "utf8");
function output(name, value) {
  if (process.argv.includes("--check")) {
    if (read(name) !== value) throw new Error(`Stale logo export: ${name}`);
  } else writeFileSync(path.join(root, name), value);
}

const master = read("docs/public/apigate.svg");
function outline(id) {
  const d = new RegExp(`<path id="${id}" d="([^"]+)"`).exec(master)?.[1];
  if (!d || !/^M[0-9 ,MLCHVSQAZ.-]+Z$/i.test(d)) throw new Error(`Invalid outline: ${id}`);
  return d;
}
const gate = outline("gate");
const tile = outline("tile");
const wordmark = outline("wordmark");
output("docs/lib/brand.json", `${JSON.stringify({ tile, gate, wordmark }, null, 2)}\n`);
const symbol = (x, y, size, bg, fg) =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="-257.25 -257.25 1200.5 1200.5"><path fill="${bg}" d="${tile}"/><path fill="${fg}" fill-rule="evenodd" d="${gate}"/></svg>`;
output(
  "docs/public/gate.svg",
  `${symbol(0, 0, 512, "#0d162c", "#ffffff")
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
  const original = read(name);
  const banner = original
    .replace(
      /<g id="letters">.*?<\/g>/,
      `<g id="letters">${symbol(56, 85, 112, ink, paper)}<svg x="200" y="100.47" width="304" height="81.06" viewBox="0 0 990 264"><path fill="${ink}" fill-rule="evenodd" d="${wordmark}"/></svg></g>`,
    )
    .replace(
      /<g id="gateway">.*?<\/g>/,
      `<g id="gateway"><path d="M751 119H819L831 131V211H751L739 199V119Z" fill="${ink}"/><path d="M760 148H809M760 165H809M760 182H809" stroke="${paper}" stroke-width="5" stroke-linecap="round"/><circle cx="774" cy="148" r="7" fill="${paper}"/><circle cx="795" cy="165" r="7" fill="${paper}"/><circle cx="780" cy="182" r="7" fill="${paper}"/></g>`,
    );
  if (!banner.includes(gate) || !banner.includes(wordmark)) {
    throw new Error(`Missing artwork in ${name}`);
  }
  output(name, banner);
}
