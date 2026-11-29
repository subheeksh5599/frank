// Run: node --test 01-franking/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ml_dsa87 } from '@noble/post-quantum/ml-dsa.js';
import { sha256 } from '@noble/hashes/sha2.js';
import * as L from './frank.mjs';

const alice = L.newIdentity('alice');
const bob = L.newIdentity('bob');
const carol = L.newIdentity('carol');
const mod = L.newIdentity('moderator');
const mallory = L.newIdentity('mallory');

const EXPIRES = 1000;
const epoch = L.newEpoch(alice, 1, EXPIRES);
const published = new Map([[1, { epochId: 1, expiresAt: EXPIRES, publicKey: epoch.key.publicKey, binding: epoch.binding }]]);
const epochOf = (id) => published.get(id);
const ctx = { epochOf, ownerPub: alice.sign.publicKey };

// A three-message conversation from Alice to Bob, each message chained to the last.
const texts = ['Pay me by Friday.', 'Or I post the photos.', 'Last warning.'];
const thread = [];
let prev = L.GENESIS;
for (const text of texts) {
  const post = L.frank({ sender: alice, epoch, recipient: bob, text, prevHash: prev });
  const opened = L.open(post, bob, epochOf, alice.sign.publicKey);
  thread.push({ post, kf: opened.kf, text: opened.text });
  prev = L.messageHash(post.C, sha256(post.envelope));
}

test('the recipient opens a franked message and sees the committed text', () => {
  assert.deepEqual(thread.map((t) => t.text), texts);
});

test('a single message is verified on report', () => {
  assert.match(L.verifyReport({ ...ctx, items: [thread[0]], now: 500 }), /^VERIFIED 1/);
});

test('a run of three consecutive messages is verified on report', () => {
  assert.match(L.verifyReport({ ...ctx, items: thread, now: 500 }), /^VERIFIED 3/);
});

test('an edited word is refused', () => {
  const edited = { ...thread[0], text: 'Pay me by Monday.' };
  assert.throws(() => L.verifyReport({ ...ctx, items: [edited], now: 500 }), /does not match the sender's commitment/);
});

test("the sender's signature moved onto a different envelope is refused", () => {
  const other = L.frank({ sender: alice, epoch, recipient: bob, text: 'Hello' });
  const moved = { ...thread[0], post: { ...thread[0].post, envelope: other.envelope } };
  assert.throws(() => L.verifyReport({ ...ctx, items: [moved], now: 500 }), /signature does not verify/);
});

test('a message franked to bob cannot be reported as if carol received it', () => {
  const rerouted = { ...thread[0], post: { ...thread[0].post, recipientId: carol.id } };
  assert.throws(() => L.verifyReport({ ...ctx, items: [rerouted], now: 500 }), /signature does not verify/);
});

test('a sender who commits to one text and seals another is rejected before anything is shown', () => {
  const dishonest = L.frank({ sender: alice, epoch, recipient: bob, text: 'Nice to meet you.', sealedText: 'Something abusive.' });
  assert.throws(() => L.open(dishonest, bob, epochOf, alice.sign.publicKey), /does not open to the committed message/);
});

test('a key not bound by the sender cannot sign as the sender', () => {
  const fake = L.newEpoch(mallory, 1, EXPIRES);
  const post = L.frank({ sender: alice, epoch: fake, recipient: bob, text: 'I owe Mallory 1000 QOR.' });
  const fakeOf = () => ({ epochId: 1, expiresAt: EXPIRES, publicKey: fake.key.publicKey, binding: fake.binding });
  assert.throws(() => L.open(post, bob, fakeOf, alice.sign.publicKey), /not bound to the sender/);
});

test('dropping the middle message from a report is refused', () => {
  assert.throws(() => L.verifyReport({ ...ctx, items: [thread[0], thread[2]], now: 500 }), /does not follow message 1/);
});

test('reordering messages in a report is refused', () => {
  assert.throws(() => L.verifyReport({ ...ctx, items: [thread[1], thread[0]], now: 500 }), /does not follow message 1/);
});

test('a report filed after the epoch expired is refused', () => {
  assert.throws(() => L.verifyReport({ ...ctx, items: [thread[0]], now: EXPIRES + 1 }), /after its epoch expired/);
});

test('once the epoch key seed is published, anyone can forge a frank that verifies cryptographically', () => {
  const forged = L.forgeWithPublishedKey({ epochSeed: epoch.seed, epochId: 1, senderId: alice.id, recipient: bob, text: 'Alice never wrote this.' });
  // Off chain the forgery is indistinguishable, which is the point: old leaks prove nothing...
  assert.match(L.verifyReport({ ...ctx, items: [forged], now: 500 }), /^VERIFIED/);
  // ...and on chain it is refused, because the report arrives after expiry.
  assert.throws(() => L.verifyReport({ ...ctx, items: [forged], now: EXPIRES + 1 }), /after its epoch expired/);
});

test('a sealed report opens only for the moderator, who can verify it', () => {
  const sealed = L.sealReport(thread, mod);
  assert.throws(() => L.openReport(sealed, carol));
  const opened = L.openReport(sealed, mod);
  const items = opened.map((o, i) => ({ post: thread[i].post, ...o }));
  assert.match(L.verifyReport({ ...ctx, items, now: 500 }), /^VERIFIED 3/);
});

test('signatures are ML-DSA-87 and envelopes are hybrid QoreSeal', () => {
  assert.equal(thread[0].post.sig.length, 4627);
  assert.equal(ml_dsa87.verify(epoch.binding, new Uint8Array(1), alice.sign.publicKey), false);
  assert.ok(thread[0].post.envelope.length > 1700);
});
