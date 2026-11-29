// Renders the four section illustrations (light cards over the original cloud backdrops)
// and the four dark part thumbnails for Frank. Every figure on them is real:
// 1,769 B is the hybrid QoreSeal envelope for "Pay me by Friday." to one recipient
// (1,720 B overhead + 32 B franking key + 17 B text), 4,627 B is an ML-DSA-87 signature.
// Run from web/: node scripts/assets/cards.mjs <original-assets-dir>
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const WEB = resolve(".");
const ORIG = resolve(process.argv[2]);
const font = (w) => pathToFileURL(join(WEB, `public/fonts/PPNeueMontreal-${w}.woff2`)).href;
const SERIF = pathToFileURL(join(WEB, "public/fonts/EBGaramond-400.woff2")).href;

function shoot(html, w, h, out) {
  const dir = join(tmpdir(), "frank-cards");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "page.html");
  writeFileSync(file, html);
  const png = join(dir, "shot.png");
  execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${w},${h}`, `--screenshot=${png}`, pathToFileURL(file).href], { stdio: "ignore" });
  execFileSync("python3", ["-c", `from PIL import Image; Image.open(${JSON.stringify(png)}).convert("RGB").save(${JSON.stringify(out)}, quality=88)`]);
  console.log("wrote", out.replace(WEB + "/", ""));
}

const base = (w, h, css, body) => `<!doctype html><html><head><style>
@font-face{font-family:M;src:url(${font(400)});font-weight:400}
@font-face{font-family:M;src:url(${font(500)});font-weight:500}
@font-face{font-family:S;src:url(${SERIF})}
*{box-sizing:border-box}html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;font-family:M;-webkit-font-smoothing:antialiased}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
${css}</style></head><body>${body}</body></html>`;

// ---- light section illustrations (1600x1000) -------------------------------------

const LIGHT = `
.bg{position:absolute;inset:0;width:1600px;height:1000px}
.card{position:absolute;background:#fafbfd;border-radius:30px;box-shadow:0 2px 3px rgba(20,30,60,.06),0 24px 60px -20px rgba(40,60,110,.35),0 0 0 1px rgba(20,30,60,.05);padding:34px 36px;color:#0b0b0c}
.lab{display:flex;align-items:center;gap:12px;font-size:19px;color:#8a8d93;margin-bottom:14px}
.dot{width:11px;height:11px;border-radius:9px;background:#c9a400}
.dot.g{background:#22a06b}.dot.r{background:#d8453d}
.title{font-size:33px;line-height:42px;letter-spacing:-.2px;margin-bottom:22px}
.row{display:flex;justify-content:space-between;font-size:21px;line-height:36px}
.row .k{color:#8a8d93}
.note{font-size:18px;line-height:26px;color:#8a8d93;margin-top:16px}
.hl{background:#ffe9a8;border-radius:4px;padding:0 3px}
.btn{display:inline-flex;align-items:center;justify-content:center;background:#0b0b0c;color:#fff;border-radius:999px;height:54px;padding:0 34px;font-size:21px}
.bubble{position:absolute;background:#fff;border-radius:20px;padding:18px 24px;font-size:24px;box-shadow:0 18px 40px -18px rgba(40,60,110,.4),0 0 0 1px rgba(20,30,60,.05)}
.ok{color:#1f8f5f}.bad{color:#c43a33}
.serif{font-family:S;font-size:34px;line-height:40px}
`;

const sections = {
  rules: `
<div class="card" style="left:520px;top:190px;width:560px;min-height:384px">
  <div class="lab"><span class="dot r"></span>Report check</div>
  <div class="title">This is not what<br/>Alice sent</div>
  <div class="row mono"><span class="k">reported</span><span>Pay me by <span class="hl">Monday.</span></span></div>
  <div class="row mono"><span class="k">committed</span><span>Pay me by Friday.</span></div>
  <div class="note">One word changed, so the commitment no longer matches. The report is refused.</div>
</div>
<div class="card" style="left:520px;top:560px;width:560px;min-height:250px;padding:30px 36px">
  <div class="row"><span class="k">Commitment</span><span class="bad">does not match</span></div>
  <div class="row"><span class="k">Signature</span><span class="ok">epoch key, bound</span></div>
  <div class="row"><span class="k">Thread order</span><span class="ok">consecutive</span></div>
  <div class="row"><span class="k">Window</span><span class="ok">open</span></div>
</div>`,
  signing: `
<div class="bubble" style="left:676px;top:306px;width:410px;height:104px;display:flex;align-items:center;justify-content:center">Report Alice's last 3 messages</div>
<div class="card" style="left:520px;top:396px;width:560px;min-height:300px">
  <div class="row" style="margin-bottom:6px"><span class="k">Reporting</span><span class="k">sealed</span></div>
  <div class="title" style="font-size:44px;margin-bottom:12px">alice</div>
  <div class="row" style="justify-content:flex-start;gap:16px"><span>3 messages</span><span class="k">→</span><span>moderator only</span></div>
  <div style="display:flex;justify-content:center;margin-top:22px"><span class="btn">Submit</span></div>
</div>`,
  guarantee: `
<div class="card" style="left:510px;top:318px;width:580px;min-height:364px">
  <div class="lab"><span class="dot g"></span>Report · verified</div>
  <div class="serif" style="margin-bottom:6px">“Pay me by Friday.”</div>
  <div class="title" style="font-size:24px;line-height:32px;color:#5d6066;margin-bottom:16px">It checks out against what Alice signed.</div>
  <div class="row"><span class="k">Signed by</span><span>alice · epoch 2</span></div>
  <div class="row"><span class="k">Commitment</span><span>matches</span></div>
  <div class="row"><span class="k">Readable by</span><span>the moderator</span></div>
  <div class="row"><span class="k">Recorded</span><span>with its block height</span></div>
</div>`,
  parts: `
<div class="card" style="left:530px;top:326px;width:540px;min-height:350px;padding:28px 30px">
  <div class="row" style="margin-bottom:14px"><span class="k">Inbox · bob</span><span style="font-size:17px;background:#fff;border-radius:999px;padding:0 14px;box-shadow:0 0 0 1px rgba(0,0,0,.08)">ML-KEM-1024 + X25519</span></div>
  ${["Pay me by Friday.", "Or I post the photos.", "Last warning."]
    .map(
      (t) => `<div style="display:flex;justify-content:space-between;align-items:center;background:#fff;border-radius:16px;padding:14px 18px;margin-top:10px;box-shadow:0 0 0 1px rgba(0,0,0,.05)">
      <span style="font-size:22px">${t}</span><span class="ok" style="font-size:17px">opened · checked</span></div>`,
    )
    .join("")}
</div>`,
};

for (const [name, body] of Object.entries(sections)) {
  const bg = pathToFileURL(join(ORIG, name, "section.webp")).href;
  shoot(base(1600, 1000, LIGHT, `<img class="bg" src="${bg}"/>${body}`), 1600, 1000, join(WEB, "public/assets", name, "section.webp"));
}

// ---- dark part thumbnails (1176x1440) -------------------------------------------------

const DARK = `
body{background:#06070a;color:#f2f3f5;position:relative}
.grid{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px);background-size:72px 72px}
.glow{position:absolute;left:50%;top:50%;width:900px;height:900px;transform:translate(-50%,-50%);background:radial-gradient(closest-side,rgba(80,120,200,.32),rgba(80,120,200,0))}
.g{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:820px;border-radius:44px;padding:58px 60px;background:linear-gradient(180deg,rgba(255,255,255,.09),rgba(255,255,255,.03)),rgba(20,22,28,.7);box-shadow:0 0 0 1.5px rgba(255,255,255,.12) inset,0 30px 80px rgba(0,0,0,.5),0 0 120px rgba(90,130,210,.18)}
.k{color:#8b919c}.lab{font-size:30px;color:#8b919c;margin-bottom:18px}
.big{font-size:60px;letter-spacing:-.5px;margin-bottom:40px}
.r{display:flex;justify-content:space-between;font-size:31px;line-height:58px}
.bar{height:16px;border-radius:9px;background:rgba(255,255,255,.1);overflow:hidden;margin-bottom:16px}
.bar i{display:block;height:100%;width:62%;background:linear-gradient(90deg,#5d8fe8,#a9c8ff)}
.ok{color:#9be3b8}.bad{color:#ff9a8f}.blue{color:#a9c8ff}
.chip{font-size:24px;border-radius:999px;padding:6px 18px;background:rgba(255,255,255,.08);color:#cfd4dc}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.serif{font-family:S;font-size:58px;line-height:66px}
`;

const parts = {
  vault: `
<div class="g">
  <div class="lab">epochs contract</div>
  <div class="big">Epoch 2</div>
  <div class="bar"><i></i></div>
  <div class="r" style="font-size:28px;line-height:40px;margin-bottom:28px"><span>window open</span><span class="k">closes at its block</span></div>
  <div class="r"><span class="k">bound by</span><span>long-term key</span></div>
  <div class="r"><span class="k">possession</span><span>proven</span></div>
  <div class="r"><span class="k">seed</span><span>published after close</span></div>
</div>`,
  builder: `
<div class="g">
  <div class="lab">reports contract</div>
  <div class="big mono" style="font-size:44px">report(3 messages)</div>
  <div class="r"><span class="k">commitment</span><span class="ok">matches</span></div>
  <div class="r"><span class="k">pqcVerify</span><span class="ok">4,627 B · valid</span></div>
  <div class="r"><span class="k">thread order</span><span class="ok">consecutive</span></div>
  <div class="r"><span class="k">window</span><span class="ok">open</span></div>
  <div class="r" style="margin-top:20px"><span class="k">result</span><span class="blue">recorded</span></div>
</div>`,
  guardians: `
<div class="g">
  <div class="r" style="margin-bottom:26px"><span class="lab" style="margin:0">from alice</span><span class="chip">opened in your browser</span></div>
  <div class="serif" style="margin-bottom:34px">“Pay me by Friday.”</div>
  <div class="r"><span class="k">envelope</span><span>1,769 B · hybrid</span></div>
  <div class="r"><span class="k">commitment</span><span class="ok">matches</span></div>
  <div class="r"><span class="k">signed by</span><span>alice · epoch 2</span></div>
</div>`,
  proof: `
<div class="g" style="width:880px">
  <div class="lab">report record</div>
  <div class="big">Every report, checked</div>
  ${[
    ["Honest report", "recorded", "ok"],
    ["Edited word", "refused", "bad"],
    ["Dropped line", "refused", "bad"],
    ["Late report", "refused", "bad"],
    ["Sealed report", "recorded", "ok"],
  ]
    .map(([a, b2, c]) => `<div class="r" style="border-top:1px solid rgba(255,255,255,.07)"><span>${a}</span><span class="${c}">${b2}</span></div>`)
    .join("")}
</div>`,
};

for (const [id, body] of Object.entries(parts)) {
  shoot(base(1176, 1440, DARK, `<div class="grid"></div><div class="glow"></div>${body}`), 1176, 1440, join(WEB, "public/assets/parts", id, "thumbnail.webp"));
}
