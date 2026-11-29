// Renders the rule tiles (public/assets/rules/tiles/*.png) and the hover-card icons
// (public/assets/parts/<id>/icon-solid{,-white}.avif) for Frank, matching the originals'
// sizes: tiles 580x264 transparent, icon + label in PP Neue Montreal; icons 80x80.
// Icons are Lucide (ISC). Run from web/: node scripts/assets/tiles.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const WEB = resolve(".");
const FONT = pathToFileURL(join(WEB, "public/fonts/PPNeueMontreal-400.woff2")).href;

const TILES = {
  "r-keyless": ["hash", "Committed text"],
  "r-limit": ["mail-check", "Signed envelope"],
  "r-delay": ["user-check", "Signed recipient"],
  "r-saved": ["list-ordered", "Thread order"],
  "r-rules": ["key-round", "Bound epoch key"],
  "r-cancel": ["scan-eye", "Checked before shown"],
  "r-freeze": ["layers", "Hybrid sealing"],
  "r-majority": ["book-key", "Registered keys"],
  "r-duress": ["shield-check", "Proof of possession"],
  "r-phonekey": ["timer", "Report window"],
  "r-builder": ["badge-check", "pqcVerify on chain"],
  "r-change": ["server-off", "No company server"],
  "r-usd": ["lock-keyhole", "Sealed report"],
  "r-proof": ["blocks", "Block-height record"],
  "r-mpc": ["refresh-cw", "Fresh key per epoch"],
  "r-topup": ["sprout", "Published seed"],
};
// Tiles with a hover card (see RULE_DETAILS in src/lib/content.ts) also need a solid icon.
const DETAIL_IDS = ["r-keyless", "r-limit", "r-delay", "r-saved", "r-rules", "r-cancel", "r-phonekey", "r-usd", "r-topup"];

async function svg(name, size, stroke, color) {
  const mod = await import(pathToFileURL(join(WEB, `node_modules/lucide-react/dist/esm/icons/${name}.mjs`)).href);
  const body = mod.__iconData.node
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== "key").map(([k, v]) => `${k}="${v}"`).join(" ")}/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

function shoot(html, width, height, out) {
  const dir = join(tmpdir(), "frank-tiles");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "page.html");
  writeFileSync(file, html);
  if (existsSync(out)) rmSync(out);
  execFileSync(CHROME, [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "--default-background-color=00000000",
    `--window-size=${width},${height}`,
    `--screenshot=${out}`,
    pathToFileURL(file).href,
  ], { stdio: "ignore" });
}

const page = (body, w, h) => `<!doctype html><html><head><style>
@font-face{font-family:M;src:url(${FONT})}
html,body{margin:0;background:transparent;width:${w}px;height:${h}px;overflow:hidden}
.t{width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center;gap:25px;font-family:M;font-size:33px;letter-spacing:-0.2px;color:#0a0a0a}
.t svg{flex:none;transform:translateY(1px)}
.i{width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center}
</style></head><body>${body}</body></html>`;

for (const [id, [icon, label]] of Object.entries(TILES)) {
  const out = join(WEB, "public/assets/rules/tiles", `${id}.png`);
  shoot(page(`<div class="t">${await svg(icon, 22, 2.2, "#0a0a0a")}<span>${label}</span></div>`, 580, 264), 580, 264, out);
  console.log("tile", id, label);
}

for (const id of DETAIL_IDS) {
  const [icon] = TILES[id];
  mkdirSync(join(WEB, "public/assets/parts", id), { recursive: true });
  for (const [suffix, color] of [["icon-solid-white", "#ffffff"], ["icon-solid", "#050505"]]) {
    const png = join(tmpdir(), `frank-${id}-${suffix}.png`);
    shoot(page(`<div class="i">${await svg(icon, 48, 2, color)}</div>`, 80, 80), 80, 80, png);
    execFileSync("python3", ["-c", `from PIL import Image; Image.open(${JSON.stringify(png)}).save(${JSON.stringify(join(WEB, "public/assets/parts", id, `${suffix}.avif`))}, quality=90)`]);
  }
  console.log("icon", id);
}
