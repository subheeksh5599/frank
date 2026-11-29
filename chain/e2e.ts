// Live end-to-end run against the deployed Frank contracts on the QoreChain testnet, with
// real ML-DSA-87 signatures checked by the chain's pqcVerify precompile. It uses the
// same module the browser console uses (web/src/lib/console/chain.ts).
//
// alice = the deployer account (~/.config/frank/deployer.env); bob = a second account
// kept in ~/.config/frank/e2e-bob.env, funded by alice. Writes chain/evidence.json.
//   npx tsx e2e.ts
import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { generatePqcRecoveryCode } from "@qorechain/sdk";
import * as C from "../web/src/lib/console/chain.ts";
import * as L from "../web/src/lib/frank/protocol.ts";
import { loadEnvFile } from "./account.mjs";

const dir = `${process.env.HOME}/.config/frank`;
const log: Record<string, unknown>[] = [];
const note = (step: string, data: Record<string, unknown>) => {
  log.push({ step, ...data });
  console.log(step.padEnd(44), JSON.stringify(data));
};

async function load(file: string, create: boolean): Promise<C.ChainAccount> {
  const path = `${dir}/${file}`;
  if (!existsSync(path)) {
    if (!create) throw new Error(`missing ${path}`);
    writeFileSync(path, `PRIVATE_KEY=0x${randomBytes(32).toString("hex")}\nQORE_PQC_RECOVERY_CODE=${generatePqcRecoveryCode()}\n`, { mode: 0o600 });
  }
  const env = loadEnvFile(path);
  return C.deriveAccount(env.PRIVATE_KEY as `0x${string}`, env.QORE_PQC_RECOVERY_CODE!);
}

const asIdentity = (name: string, a: C.ChainAccount) =>
  L.makeIdentity({ name, address: a.evm, signPub: a.acc.pqc.publicKey, signSecret: a.acc.pqc.secretKey });

const waitFor = async (height: number) => {
  while ((await C.evmHeight()) < height) await new Promise((r) => setTimeout(r, 2000));
};

async function ready(name: string, a: C.ChainAccount, funder: C.ChainAccount | null) {
  let s = await C.accountState(a);
  if (s.uqor < 1_500_000n && funder) note(`${name}: funded 3 QOR`, { ...(await C.sendQor(funder, a.cosmos, 3_000_000n)), to: a.cosmos });
  await new Promise((r) => setTimeout(r, 6000));
  s = await C.accountState(a);
  if (s.pqc === "none") note(`${name}: PQC key registered`, { ...(await C.registerPqcKey(a)) });
  await new Promise((r) => setTimeout(r, 6000));
  s = await C.accountState(a);
  if (!s.window.live || s.window.remainingTxs < 4n) note(`${name}: EVM window opened`, { ...(await C.openWindow(a, 3000n, 12n)) });
  await new Promise((r) => setTimeout(r, 6000));
  s = await C.accountState(a);
  note(`${name}: state`, { evm: a.evm, cosmos: a.cosmos, uqor: s.uqor.toString(), pqc: s.pqc, window: s.window.live, txsLeft: s.window.remainingTxs.toString() });
}

/** The chain's verdict on a report, without mining it. */
async function verdict(label: string, a: C.ChainAccount, call: ReturnType<typeof C.reportCall>) {
  try {
    await C.simulateEvm(a, call);
    note(`refusal drill: ${label}`, { chain: "ACCEPTED (unexpected)" });
  } catch (e) {
    note(`refusal drill: ${label}`, { chain: e instanceof C.ChainRefusal ? e.message : `error: ${(e as Error).message}` });
  }
}

const aliceAcc = await load("deployer.env", false);
const bobAcc = await load("e2e-bob.env", true);
await ready("alice", aliceAcc, null);
await ready("bob", bobAcc, aliceAcc);

const alice = asIdentity("alice", aliceAcc);
const bob = asIdentity("bob", bobAcc);
// Bob publishes his ML-KEM-1024 key in the chain's KEM registry; Alice seals only to that key.
if ((await C.kemState(bobAcc.cosmos, bob.seal.mlkemPublicKey)) !== "this key") note("bob: ML-KEM-1024 key published", { ...(await C.registerKemKey(bobAcc, bob.seal.mlkemPublicKey)) });
await new Promise((r) => setTimeout(r, 5000));
note("alice: bob's key read from the KEM registry", { matches: (await C.kemState(bobAcc.cosmos, bob.seal.mlkemPublicKey)) === "this key" });
const moderator = L.newIdentity("moderator");
const carol = L.newIdentity("carol");

// 1. Alice registers an epoch key, bound by her registered long-term key.
const h0 = await C.evmHeight();
const epochId = Number(await C.publicClient.readContract({ address: C.EPOCHS_ADDRESS, abi: C.EPOCHS_ABI, functionName: "epochCount", args: [alice.address as `0x${string}`] })) || 1;
const epoch = L.newEpoch(alice, epochId, h0 + 600);
note("alice: epoch registered", { epochId, expiresAt: epoch.expiresAt, ...(await C.registerEpoch(aliceAcc, epoch)) });
const onChain = await C.readEpoch(alice.address, epochId);
note("alice: epoch read back", { pubHashMatches: onChain?.pubHash === C.keccakHex(epoch.publicKey), expiresAt: onChain?.expiresAt });

// Bob publishes his X25519 key on FrankMailbox: the second half of the hybrid seal.
const bobX = await C.readX25519(bob.address);
if (!bobX || !L.eq(bobX, bob.seal.x25519PublicKey)) note("bob: X25519 key published on FrankMailbox", { ...(await C.publishX25519(bobAcc, bob.seal.x25519PublicKey)) });

// 2. Alice franks three messages to Bob and delivers each through FrankMailbox, sealed to
//    the ML-KEM-1024 key from the KEM registry and the X25519 key from the mailbox.
//    Bob reads the Posted events, opens each delivery and checks it.
const epochOf: L.EpochLookup = (sid, id) => (L.eq(sid, alice.id) && id === epochId ? L.publicEpoch(epoch, false) : undefined);
const texts = ["Pay me by Friday.", "Or I post the photos.", "Last warning."];
const thread: L.ReportItem[] = [];
let prev = L.GENESIS;
const x = (await C.readX25519(bob.address))!;
const posted: string[] = [];
for (const text of texts) {
  const post = L.frank({ sender: alice, epoch, recipient: bob, text, prevHash: prev });
  const sealed = L.sealDelivery(post, { mlkemPublicKey: bob.seal.mlkemPublicKey, x25519PublicKey: x });
  const r = await C.postSealed(aliceAcc, bob.address, sealed);
  note(`alice: message ${posted.length + 1} delivered on FrankMailbox`, { ...r, sealedBytes: sealed.length });
  posted.push(r.hash);
  prev = L.postHash(post);
}
const inbox = (await C.inboxOf(bob.address)).filter((d) => posted.includes(d.tx));
for (const d of inbox) {
  const post = L.openDelivery(d.sealed, bob);
  if (!L.eq(post.senderId, L.idOf(d.from))) throw new Error("delivered by someone other than the sender");
  const opened = L.open(post, bob, epochOf, alice.signPub);
  thread.push({ post, kf: opened.kf, text: opened.text });
}
note("bob: read 3 deliveries from chain and opened them", { texts: thread.map((t) => t.text), envelopeBytes: thread.map((t) => t.post.envelope.length), sigBytes: thread[0]!.post.sig.length });

const base = { sender: alice.address, epochId, epochPub: epoch.publicKey };

// 3. Refusals, each one the live contract's own verdict (eth_call).
await verdict("edited word", bobAcc, C.reportCall({ ...base, items: [{ ...thread[0]!, text: "Pay me by Monday." }, ...thread.slice(1)] }));
await verdict("middle message dropped", bobAcc, C.reportCall({ ...base, items: [thread[0]!, thread[2]!] }));
await verdict("first two swapped", bobAcc, C.reportCall({ ...base, items: [thread[1]!, thread[0]!, thread[2]!] }));
await verdict("claimed as sent to carol", bobAcc, C.reportCall({ ...base, items: [{ ...thread[0]!, post: { ...thread[0]!.post, recipientId: carol.id } }] }));
const decoy = L.frank({ sender: alice, epoch, recipient: bob, text: "decoy" });
await verdict("signature moved to another envelope", bobAcc, C.reportCall({ ...base, items: [{ ...thread[0]!, post: { ...thread[0]!.post, envelope: decoy.envelope } }] }));
const unbound = L.newEpoch(alice, epochId, epoch.expiresAt);
// Sealed mode, so the contract goes straight to the epoch key (no commitment to check).
await verdict("key alice never bound", bobAcc, C.reportCall({ ...base, epochPub: unbound.publicKey, items: [{ post: L.frank({ sender: alice, epoch: unbound, recipient: bob, text: "I owe Mallory 1000 QOR." }), kf: new Uint8Array(32), text: "" }], moderator: moderator.address, sealed: new Uint8Array([1]) }));
await verdict("signature by an unbound key, with alice's real epoch key named", bobAcc, C.reportCall({ ...base, items: [{ post: L.frank({ sender: alice, epoch: unbound, recipient: bob, text: "I owe Mallory 1000 QOR." }), kf: new Uint8Array(32), text: "" }], moderator: moderator.address, sealed: new Uint8Array([1]) }));
await verdict("filed by someone who is not the recipient", aliceAcc, C.reportCall({ ...base, items: thread }));

// 4. Honest reports, mined: one public, one sealed to the moderator.
const pub = await C.fileReport(bobAcc, C.reportCall({ ...base, items: thread }));
note("bob: public report mined", { ...pub });
const sealed = L.sealReport(thread, moderator);
const sea = await C.fileReport(bobAcc, C.reportCall({ ...base, items: thread, moderator: moderator.address, sealed }));
note("bob: sealed report mined", { ...sea, sealedBytes: sealed.length });

// 5. Read back from the chain: the moderator opens the sealed blob and re-checks it against the posts in the tx.
const reports = await C.listReports();
const mine = reports.find((r) => r.tx === sea.hash)!;
const back = await C.postsOfReport(sea.hash);
const openings = L.openReport(L.fromHex(mine.sealedBlob!.slice(2)), moderator);
const items = back.posts.map((p, i) => ({
  post: { envelope: new Uint8Array(0), envHash: p.envHash, C: p.C, sig: p.sig, prevHash: p.prevHash, epochId: back.epochId, senderId: L.idOf(back.sender), recipientId: p.recipientId },
  ...openings[i]!,
}));
note("moderator: sealed report re-checked", { verified: L.verifyReport({ items, epochOf, ownerPub: alice.signPub, now: mine.block }), texts: openings.map((o) => o.text) });
note("chain: public report texts", { texts: reports.find((r) => r.tx === pub.hash)?.texts });

// 6. Window and seed: a short epoch, a late report, then the seed published and a forgery refused.
const h1 = await C.evmHeight();
const short = L.newEpoch(alice, epochId + 1, h1 + 12);
note("alice: short epoch registered", { epochId: short.epochId, expiresAt: short.expiresAt, ...(await C.registerEpoch(aliceAcc, short)) });
const shortOf: L.EpochLookup = (sid, id) => (L.eq(sid, alice.id) && id === short.epochId ? L.publicEpoch(short, false) : undefined);
const late = L.frank({ sender: alice, epoch: short, recipient: bob, text: "See you at 9." });
const lateOpen = L.open(late, bob, shortOf, alice.signPub);
const shortBase = { sender: alice.address, epochId: short.epochId, epochPub: short.publicKey };
await C.simulateEvm(bobAcc, C.reportCall({ ...shortBase, items: [{ post: late, ...lateOpen }] }));
note("refusal drill: in-window report (control)", { chain: "accepted by eth_call" });
await waitFor(short.expiresAt + 1);
await verdict("reported after the epoch closed", bobAcc, C.reportCall({ ...shortBase, items: [{ post: late, ...lateOpen }] }));
note("alice: seed published", { ...(await C.publishSeed(aliceAcc, short.epochId, short.seed)) });
const s = await C.readEpoch(alice.address, short.epochId);
note("seed read back", { published: s?.published, derivesRegisteredKey: L.seedMatches(L.fromHex(s!.seed.slice(2)), short.publicKey) });
const forged = L.forgeWithSeed({ seed: short.seed, epochId: short.epochId, senderId: alice.id, recipient: bob, text: "Alice never wrote this." });
await verdict("forgery with the published seed", bobAcc, C.reportCall({ ...shortBase, items: [forged] }));

writeFileSync(new URL("./evidence.json", import.meta.url), JSON.stringify({ ranAt: new Date().toISOString(), deployment: C.DEPLOYMENT_INFO, steps: log }, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n");
console.log("wrote chain/evidence.json");
