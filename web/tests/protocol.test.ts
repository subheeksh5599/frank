// Run: npm test (node --test, with Node's built-in TypeScript stripping).
// The browser build of the protocol must reach the same verdicts as the reference in experiments/.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../src/lib/frank/protocol.ts";

const alice = L.newIdentity("alice");
const bob = L.newIdentity("bob");
const carol = L.newIdentity("carol");
const mod = L.newIdentity("moderator");
const mallory = L.newIdentity("mallory");

const EXPIRES = 1000;
const epoch = L.newEpoch(alice, 1, EXPIRES);
const epochOf: L.EpochLookup = (sender, id) => (L.eq(sender, alice.id) && id === 1 ? L.publicEpoch(epoch, false) : undefined);
const ctx = { epochOf, ownerPub: alice.signPub };

const texts = ["Pay me by Friday.", "Or I post the photos.", "Last warning."];
const thread: L.ReportItem[] = [];
let prev: L.Bytes = L.GENESIS;
for (const text of texts) {
  const post = L.frank({ sender: alice, epoch, recipient: bob, text, prevHash: prev });
  const opened = L.open(post, bob, epochOf, alice.signPub);
  thread.push({ post, kf: opened.kf, text: opened.text });
  prev = L.postHash(post);
}
const t0 = thread[0]!;

test("the recipient opens a franked message and sees the committed text", () => {
  assert.deepEqual(thread.map((t) => t.text), texts);
});

test("a run of three consecutive messages is verified", () => {
  assert.equal(L.verifyReport({ ...ctx, items: thread, now: 500 }), 3);
});

test("an edited word is refused", () => {
  assert.throws(() => L.verifyReport({ ...ctx, items: [{ ...t0, text: "Pay me by Monday." }], now: 500 }), /does not match the sender's commitment/);
});

test("a signature moved onto a different envelope is refused", () => {
  const other = L.frank({ sender: alice, epoch, recipient: bob, text: "Hello" });
  assert.throws(() => L.verifyReport({ ...ctx, items: [{ ...t0, post: { ...t0.post, envelope: other.envelope } }], now: 500 }), /signature does not verify/);
});

test("a message cannot be reported as sent to someone else", () => {
  assert.throws(() => L.verifyReport({ ...ctx, items: [{ ...t0, post: { ...t0.post, recipientId: carol.id } }], now: 500 }), /signature does not verify/);
});

test("a sender who commits to one text and seals another is rejected before display", () => {
  const dishonest = L.frank({ sender: alice, epoch, recipient: bob, text: "Nice to meet you.", sealedText: "Something abusive." });
  assert.throws(() => L.open(dishonest, bob, epochOf, alice.signPub), /does not open to the committed message/);
});

test("a key the sender never bound cannot sign as the sender", () => {
  const fake = L.newEpoch(mallory, 1, EXPIRES);
  const post = L.frank({ sender: alice, epoch: fake, recipient: bob, text: "I owe Mallory 1000 QOR." });
  assert.throws(() => L.open(post, bob, () => L.publicEpoch(fake, false), alice.signPub), /not bound to the sender/);
});

test("dropping or reordering messages is refused", () => {
  assert.throws(() => L.verifyReport({ ...ctx, items: [thread[0]!, thread[2]!], now: 500 }), /does not follow message 1/);
  assert.throws(() => L.verifyReport({ ...ctx, items: [thread[1]!, thread[0]!], now: 500 }), /does not follow message 1/);
});

test("a late report is refused, and a forgery after the seed is published is refused on chain", () => {
  assert.throws(() => L.verifyReport({ ...ctx, items: [t0], now: EXPIRES + 1 }), /after its epoch expired/);
  const forged = L.forgeWithSeed({ seed: epoch.seed, epochId: 1, senderId: alice.id, recipient: bob, text: "Alice never wrote this." });
  assert.equal(L.verifyReport({ ...ctx, items: [forged], now: 500 }), 1);
  assert.throws(() => L.verifyReport({ ...ctx, items: [forged], now: EXPIRES + 1 }), /after its epoch expired/);
  assert.ok(L.seedMatches(epoch.seed, epoch.publicKey));
});

test("a sealed report opens only for the moderator", () => {
  const sealed = L.sealReport(thread, mod);
  assert.throws(() => L.openReport(sealed, carol));
  const items = L.openReport(sealed, mod).map((o, i) => ({ post: thread[i]!.post, ...o }));
  assert.equal(L.verifyReport({ ...ctx, items, now: 500 }), 3);
});

test("an identity is its account, padded to 32 bytes", () => {
  assert.equal(alice.id.length, 32);
  assert.ok(alice.id.slice(0, 12).every((x) => x === 0));
  assert.equal(L.addressOf(alice.id), alice.address);
  assert.equal(t0.post.sig.length, L.SIZES.mldsaSig);
});

test("a post round-trips through a sealed delivery, and only its recipient can open it", () => {
  const sealed = L.sealDelivery(t0.post, { mlkemPublicKey: bob.seal.mlkemPublicKey, x25519PublicKey: bob.seal.x25519PublicKey });
  const back = L.openDelivery(sealed, bob);
  assert.ok(L.eq(L.postHash(back), L.postHash(t0.post)));
  assert.ok(L.eq(back.sig, t0.post.sig));
  assert.equal(L.open(back, bob, epochOf, alice.signPub).text, texts[0]);
  assert.throws(() => L.openDelivery(sealed, carol));
});
