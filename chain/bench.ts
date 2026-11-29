// Benchmarks for docs/BENCHMARKS.md. Two parts:
//   1. client: wall-clock time of each protocol step, run with the same module the browser
//      console uses (web/src/lib/frank/protocol.ts), median of RUNS runs, plus byte sizes.
//   2. chain: gas for reports of 1..8 messages, measured by eth_estimateGas against the
//      deployed FrankReports with real ML-DSA-87 signatures checked by pqcVerify. It mines
//      one transaction (an epoch registration for alice); every estimate is free.
// Writes chain/bench.json.   npx tsx bench.ts
import { writeFileSync } from "node:fs";
import { cpus } from "node:os";
import * as C from "../web/src/lib/console/chain.ts";
import * as L from "../web/src/lib/frank/protocol.ts";
import { loadEnvFile } from "./account.mjs";

const RUNS = 30;
const dir = `${process.env.HOME}/.config/frank`;
const acct = (f: string) => {
  const env = loadEnvFile(`${dir}/${f}`);
  return C.deriveAccount(env.PRIVATE_KEY as `0x${string}`, env.QORE_PQC_RECOVERY_CODE!);
};

function time<T>(label: string, fn: () => T) {
  fn(); // warm up
  const ms: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const t = performance.now();
    fn();
    ms.push(performance.now() - t);
  }
  ms.sort((a, b) => a - b);
  const row = { step: label, medianMs: +ms[RUNS >> 1]!.toFixed(2), p90Ms: +ms[Math.floor(RUNS * 0.9)]!.toFixed(2) };
  console.log(label.padEnd(58), row.medianMs, "ms");
  return row;
}

// ---- 1. client ----------------------------------------------------------
const a = L.newIdentity("alice");
const b = L.newIdentity("bob");
const mod = L.newIdentity("moderator");
const ep = L.newEpoch(a, 1, 1_000_000);
const epochOf: L.EpochLookup = (sid, id) => (L.eq(sid, a.id) && id === 1 ? L.publicEpoch(ep, false) : undefined);
const text = "Pay me by Friday.";
const post = L.frank({ sender: a, epoch: ep, recipient: b, text });
const delivery = L.sealDelivery(post, b.seal);
const opened = L.open(post, b, epochOf, a.signPub);
const thread: L.ReportItem[] = [];
let prev = L.GENESIS;
for (const t of ["Pay me by Friday.", "Or I post the photos.", "Last warning."]) {
  const p = L.frank({ sender: a, epoch: ep, recipient: b, text: t, prevHash: prev });
  thread.push({ post: p, ...L.open(p, b, epochOf, a.signPub) });
  prev = L.postHash(p);
}
const sealedReport = L.sealReport(thread, mod);

const client = [
  time("make an identity (ML-DSA-87 + ML-KEM-1024 + X25519 keys)", () => L.newIdentity("x")),
  time("make an epoch key and bind it with the long-term key", () => L.newEpoch(a, 2, 1_000_000)),
  time("frank one message (commit, seal, sign)", () => L.frank({ sender: a, epoch: ep, recipient: b, text })),
  time("seal it for delivery to the recipient", () => L.sealDelivery(post, b.seal)),
  time("recipient opens the delivery", () => L.openDelivery(delivery, b)),
  time("recipient opens and checks the message (2 signature checks)", () => L.open(post, b, epochOf, a.signPub)),
  time("check a 3-message report (what the contract checks)", () => L.verifyReport({ items: thread, epochOf, ownerPub: a.signPub, now: 1 })),
  time("seal a 3-message report to the moderator", () => L.sealReport(thread, mod)),
  time("moderator opens a sealed 3-message report", () => L.openReport(sealedReport, mod)),
];
const sizes = {
  text: new TextEncoder().encode(text).length,
  envelope: post.envelope.length,
  signature: post.sig.length,
  epochPublicKey: ep.publicKey.length,
  binding: ep.binding.length,
  delivery: delivery.length,
  sealedReport3: sealedReport.length,
};
console.log(sizes, opened.text === text);

// ---- 2. chain -------------------------------------------------------------
const aliceAcc = await acct("deployer.env");
const bobAcc = await acct("e2e-bob.env");
const alice = L.makeIdentity({ name: "alice", address: aliceAcc.evm, signPub: aliceAcc.acc.pqc.publicKey, signSecret: aliceAcc.acc.pqc.secretKey });
const bob = L.makeIdentity({ name: "bob", address: bobAcc.evm, signPub: bobAcc.acc.pqc.publicKey, signSecret: bobAcc.acc.pqc.secretKey });
const moderator = L.newIdentity("moderator");
const st = await C.accountState(aliceAcc);
if (!st.window.live || st.window.remainingTxs < 2n) await C.openWindow(aliceAcc, 3000n, 12n);
const epochId = Number(await C.publicClient.readContract({ address: C.EPOCHS_ADDRESS, abi: C.EPOCHS_ABI, functionName: "epochCount", args: [alice.address as `0x${string}`] })) + 1;
const h = await C.evmHeight();
const epoch = L.newEpoch(alice, epochId, h + 600);
const reg = await C.registerEpoch(aliceAcc, epoch);
console.log("epoch registered", epochId, reg);
await new Promise((r) => setTimeout(r, 4000));

const liveEpochOf: L.EpochLookup = (sid, id) => (L.eq(sid, alice.id) && id === epochId ? L.publicEpoch(epoch, false) : undefined);
const say = (i: number, len: number) => `Message ${i + 1}: ` + "x".repeat(Math.max(0, len - 12));
function threadOf(n: number, len = 20) {
  const items: L.ReportItem[] = [];
  let p = L.GENESIS;
  for (let i = 0; i < n; i++) {
    const post = L.frank({ sender: alice, epoch, recipient: bob, text: say(i, len), prevHash: p });
    items.push({ post, ...L.open(post, bob, liveEpochOf, alice.signPub) });
    p = L.postHash(post);
  }
  return items;
}
const gas = async (call: ReturnType<typeof C.reportCall>) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Number(await C.publicClient.estimateContractGas({ ...(call as any), account: bobAcc.evm as `0x${string}` }));

const base = { sender: alice.address, epochId, epochPub: epoch.publicKey };
const chain: { messages: number; textBytes: number; publicGas: number; sealedGas: number; sealedBytes: number }[] = [];
for (const [n, len] of [[1, 20], [2, 20], [3, 20], [5, 20], [8, 20], [1, 500]] as const) {
  const items = threadOf(n, len);
  const sealed = L.sealReport(items, moderator);
  const row = {
    messages: n,
    textBytes: len,
    publicGas: await gas(C.reportCall({ ...base, items })),
    sealedGas: await gas(C.reportCall({ ...base, items, moderator: moderator.address, sealed })),
    sealedBytes: sealed.length,
  };
  console.log(row);
  chain.push(row);
}

writeFileSync(
  new URL("./bench.json", import.meta.url),
  JSON.stringify({ ranAt: new Date().toISOString(), machine: `${cpus()[0]!.model}, ${cpus().length} cores, Node ${process.version}`, runs: RUNS, client, sizes, chain, epoch: { epochId, ...reg } }, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n",
);
console.log("wrote chain/bench.json");
