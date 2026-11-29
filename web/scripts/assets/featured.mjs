// Renders the featured image (docs/featured.png, 1600x900) from the site's own artwork:
// the night sky backdrop, the seal badge and the site's fonts.
//   node scripts/assets/featured.mjs        (run from web/)
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const WEB = resolve(".");
const url = (p) => pathToFileURL(join(WEB, p)).href;
const W = 1600;
const H = 900;

const html = `<!doctype html><html><head><style>
@font-face { font-family: Serif; src: url(${url("public/fonts/EBGaramond-400.woff2")}); }
@font-face { font-family: Sans; src: url(${url("public/fonts/PPNeueMontreal-400.woff2")}); font-weight: 400; }
@font-face { font-family: Sans; src: url(${url("public/fonts/PPNeueMontreal-500.woff2")}); font-weight: 500; }
html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; }
body { background: #030512 url(${url("public/assets/hero/night/background.avif")}) center / cover no-repeat; color: #eef1ff; font-family: Sans; }
.veil { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 42%, rgba(3,5,18,0) 0%, rgba(3,5,18,.55) 70%, rgba(3,5,18,.8) 100%); }
.wrap { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.badge { width: 176px; height: 176px; image-rendering: auto; filter: drop-shadow(0 0 28px rgba(170,180,255,.35)); }
h1 { font-family: Serif; font-weight: 400; font-size: 168px; letter-spacing: 6px; margin: 4px 0 6px; line-height: 1; }
p { font-size: 34px; margin: 0; color: #d6dbf5; max-width: 1100px; line-height: 1.3; }
.chips { margin-top: 44px; display: flex; gap: 14px; }
.chip { font-weight: 500; font-size: 22px; padding: 10px 20px; border: 1px solid rgba(214,219,245,.35); border-radius: 999px; background: rgba(10,14,40,.45); }
</style></head><body><div class="veil"></div><div class="wrap">
<img class="badge" src="${url("public/assets/header/night-logo.avif")}">
<h1>Frank</h1>
<p>Prove what a sealed message said.<br>On chain, post-quantum, and only while it matters.</p>
<div class="chips"><span class="chip">ML-DSA-87 signatures</span><span class="chip">QoreSeal hybrid sealing</span><span class="chip">pqcVerify on QoreChain</span></div>
</div></body></html>`;

const dir = join(tmpdir(), "frank-featured");
mkdirSync(dir, { recursive: true });
const file = join(dir, "page.html");
writeFileSync(file, html);
const out = resolve("../docs/featured.png");
execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${W},${H}`, `--virtual-time-budget=4000`, `--screenshot=${out}`, pathToFileURL(file).href], { stdio: "ignore" });
console.log("wrote", out);
