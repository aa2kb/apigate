// Writes the README header art: flow-light.svg and flow-dark.svg (same art, two palettes).
// House frame: 1120 x 330, top-left and bottom-right corners cut at 40, a 32 px grid drifting diagonally,
// the logo and a short mono tagline on the left, the product's motion on the right (requests through the gateway).
// The logo lockup and the gateway tile are written by scripts/brand.mjs from docs/public/apigate.svg;
// this file writes the same markup, so `node scripts/brand.mjs --check` stays green.
// Self-contained SVG: CSS animation only, no scripts, external fonts or images. Motion runs only when the reader allows it.
// Run from the repo root: node .github/assets/banner.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { readBrand } from "../../scripts/read-brand.ts";

const here = import.meta.dirname;
const { tile, gate, wordmark } = readBrand(
  readFileSync(join(here, "../../docs/lib/brand.json"), "utf8"),
);

const palettes = {
  light: {
    bg: "#f7faff",
    mesh: "#89a9fa",
    meshOpacity: 0.46,
    ink: "#0d162c",
    paper: "#fff",
    tag: "#0b2257",
    line: "#89a9fa",
    packet: "#2056ef",
    icon: "#2056ef",
    live: "#047960",
    text: "#0b2257",
  },
  dark: {
    bg: "#081328",
    mesh: "#43629f",
    meshOpacity: 0.46,
    ink: "#fff",
    paper: "#0d162c",
    tag: "#f4f8ff",
    line: "#43629f",
    packet: "#7fa7ff",
    icon: "#7fa7ff",
    live: "#55ebbf",
    text: "#f4f8ff",
  },
};

const W = 1120;
const H = 330;
const CUT = 40;
const mono = "ui-monospace,SFMono-Regular,Menlo,monospace";
const DUR = 3.75;

// Three callers (app, CLI, API) enter one gateway and reach three upstream APIs.
const rows = [65, 165, 265];
const hub = { x: 785, y: 165 };

/** @param {number} y - Vertical center of the request row. */
const flowPath = (y) =>
  `M610 ${y} H648 Q670 ${y} 699 ${(y + hub.y) / 2} T754 ${hub.y} H818 Q846 ${hub.y} 875 ${(y + hub.y) / 2} T932 ${y} H983`;

// Icons for the three callers, drawn in a 48 x 44 card whose top-left is (x, y).
/** @type {ReadonlyArray<(x: number, y: number, palette: typeof palettes.light) => string>} */
const callerIcons = [
  // App: a window with a title bar.
  (x, y, c) =>
    `<rect x="${x + 13}" y="${y + 12}" width="22" height="20" rx="4" stroke="${c.icon}" stroke-width="3" fill="none"/><path d="M${x + 13} ${y + 19}H${x + 35}" stroke="${c.icon}" stroke-width="3"/>`,
  // CLI: a prompt.
  (x, y, c) =>
    `<path d="M${x + 16} ${y + 16}l7 6-7 6m11 0h8" stroke="${c.icon}" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  // API: braces.
  (x, y, c) =>
    `<path d="M${x + 19} ${y + 12}c-4 0-5 2-5 5v2c0 2-1 3-3 3 2 0 3 1 3 3v2c0 3 1 5 5 5M${x + 29} ${y + 12}c4 0 5 2 5 5v2c0 2 1 3 3 3-2 0-3 1-3 3v2c0 3-1 5-5 5" stroke="${c.icon}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
];

/** @param {typeof palettes.light} c - Palette for the paths and packets. */
function flows(c) {
  return rows
    .map((y, i) => {
      const d = flowPath(y);
      const delay = (-(i * DUR) / 3).toFixed(2);
      return `
  <path d="${d}" stroke="${c.line}" stroke-width="3" fill="none"/>
  <path class="packet" d="${d}" pathLength="100" stroke="${c.packet}" stroke-width="7" stroke-linecap="round" stroke-dasharray="4 96" fill="none" style="animation-delay:${delay}s"/>`;
    })
    .join("");
}

/** @param {typeof palettes.light} c - Palette for the caller icons and frames. */
function callers(c) {
  return rows
    .map((y, i) => {
      const draw = callerIcons.at(i);
      if (!draw) throw new Error(`Missing caller icon for row ${i}`);
      return `
  <rect x="562" y="${y - 22}" width="48" height="44" rx="12" fill="${c.bg}" stroke="${c.line}" stroke-width="2"/>
  ${draw(562, y - 22, c)}`;
    })
    .join("");
}

// Upstream APIs: a small card with two status rows. The dot lights as each request lands.
/** @param {typeof palettes.light} c - Palette for the upstream status cards. */
function upstreams(c) {
  return rows
    .map((y, i) => {
      const x = 983;
      const delay = (-(i * DUR) / 3).toFixed(2);
      return `
  <g>
    <rect x="${x}" y="${y - 26}" width="92" height="52" rx="12" fill="${c.bg}" stroke="${c.line}" stroke-width="2"/>
    <circle class="live" cx="${x + 15}" cy="${y - 9}" r="5" fill="${c.live}" style="animation-delay:${delay}s"/>
    <path d="M${x + 28} ${y - 9}h46" stroke="${c.text}" opacity=".6" stroke-width="4" stroke-linecap="round"/>
    <circle cx="${x + 15}" cy="${y + 9}" r="5" fill="${c.line}"/>
    <path d="M${x + 28} ${y + 9}h30" stroke="${c.text}" opacity=".6" stroke-width="4" stroke-linecap="round"/>
  </g>`;
    })
    .join("");
}

// The gateway: a ring with a travelling node around the cut tile (the tile markup is the one scripts/brand.mjs writes).
/** @param {typeof palettes.light} c - Palette for the central gateway. */
function hubArt(c) {
  const { x, y } = hub;
  return `
  <circle cx="${x}" cy="${y}" r="77" stroke="${c.packet}" stroke-width="2" opacity=".28" fill="${c.bg}"/>
  <g class="orbit"><circle cx="${x}" cy="${y}" r="77" fill="none" stroke="${c.packet}" stroke-width="2" stroke-dasharray="2 10" opacity=".55"/><circle cx="${x}" cy="${y - 77}" r="7" fill="${c.bg}" stroke="${c.packet}" stroke-width="3"/></g>
  <g id="gateway"><path d="M751 119H819L831 131V211H751L739 199V119Z" fill="${c.ink}"/><path d="M760 148H809M760 165H809M760 182H809" stroke="${c.paper}" stroke-width="5" stroke-linecap="round"/><circle cx="774" cy="148" r="7" fill="${c.paper}"/><circle cx="795" cy="165" r="7" fill="${c.paper}"/><circle cx="780" cy="182" r="7" fill="${c.paper}"/></g>`;
}

/** @param {typeof palettes.light} c - Palette for the complete banner. */
function svg(c) {
  const mark = `<svg x="56" y="85" width="112" height="112" viewBox="-257.25 -257.25 1200.5 1200.5"><path fill="${c.ink}" d="${tile}"/><path fill="${c.paper}" fill-rule="evenodd" d="${gate}"/></svg>`;
  const word = `<svg x="200" y="100.47" width="304" height="81.06" viewBox="0 0 990 264"><path fill="${c.ink}" fill-rule="evenodd" d="${wordmark}"/></svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="title desc">
<title id="title">APIGate</title><desc id="desc">Requests from an app, the CLI and the API pass through the APIGate gateway to three upstream APIs.</desc>
<defs>
 <pattern id="mesh" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" stroke="${c.mesh}" stroke-width="1.2" fill="none"/></pattern>
 <linearGradient id="wash"><stop stop-color="${c.bg}"/><stop offset="1" stop-color="${c.bg}" stop-opacity=".15"/></linearGradient>
 <clipPath id="frame"><path d="M${CUT} 0H${W}V${H - CUT}L${W - CUT} ${H}H0V${CUT}Z"/></clipPath>
</defs>
<style>
@keyframes flow{to{stroke-dashoffset:-100}}
@keyframes slide{to{transform:translate(32px,32px)}}
@keyframes rise{from{transform:translateY(10px);opacity:0}to{transform:translateY(0);opacity:1}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes live{0%{opacity:1}45%,100%{opacity:.35}}
.orbit{transform-origin:${hub.x}px ${hub.y}px}
@media (prefers-reduced-motion:no-preference){
.mesh{animation:slide 12s linear infinite}
.word{animation:rise .7s cubic-bezier(.22,1,.36,1) both}
.tag{animation:fade .6s .45s ease-out both}
.packet{animation:flow ${DUR}s linear infinite}
.orbit{animation:spin 14s linear infinite}
.live{animation:live ${DUR}s linear infinite}
}
</style>
<g clip-path="url(#frame)">
<rect width="${W}" height="${H}" fill="${c.bg}"/><rect class="mesh" x="-64" y="-64" width="${W + 96}" height="${H + 96}" fill="url(#mesh)" opacity="${c.meshOpacity}"/><rect width="${W}" height="${H}" fill="url(#wash)"/>
<g class="word"><g id="letters">${mark}${word}</g></g>
<text class="tag" x="56" y="250" font-family="${mono}" font-size="22" letter-spacing="3" fill="${c.tag}">ROUTE / PROTECT / OBSERVE</text>
${flows(c)}
${callers(c)}
${upstreams(c)}
${hubArt(c)}
</g></svg>
`;
}

for (const [theme, palette] of Object.entries(palettes)) {
  writeFileSync(join(here, `flow-${theme}.svg`), svg(palette));
}
