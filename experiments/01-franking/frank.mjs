// Frank franking, reference implementation (off chain).
//
// A franked message is a normal QoreSeal envelope (ML-KEM-1024 + X25519 hybrid)
// whose plaintext carries a franking key k_f. The sender commits to the message
// with C = SHA-256(tag ‖ k_f ‖ m) and signs (C, envelope hash, recipient,
// previous message hash, epoch) with a short-lived ML-DSA-87 key that its
// long-term ML-DSA-87 key has bound to an expiry height.
//
// What the contract will check is in `verifyReport`; everything here is the
// spec the Solidity and browser code must agree with.
import * as qs from '@qorechain/qoreseal';
import { ml_dsa87 } from '@noble/post-quantum/ml-dsa.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from 'node:crypto';

export const CHAIN_ID = 'qorechain-diana';
export const PURPOSE = 'frank-message';
const enc = new TextEncoder();
const TAG_COMMIT = enc.encode('frank-v1/commit');
const TAG_SIGN = enc.encode('frank-v1/sign');
const TAG_BIND = enc.encode('frank-v1/epoch');
export const GENESIS = new Uint8Array(32);
// The deployed FrankEpochs contract the binding is made for (chain/deployments.json).
export const EVM_CHAIN_ID = 9800;
export const EPOCHS_CONTRACT = Buffer.from('a40ba6d5ea2ff3b117f92456aab242941d6f02f4', 'hex');

export const cat = (...xs) => {
  const out = new Uint8Array(xs.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of xs) { out.set(x, o); o += x.length; }
  return out;
};
const u32 = (n) => new Uint8Array([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const u64 = (n) => cat(u32(Math.floor(n / 2 ** 32)), u32(n >>> 0));
export const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const hex = (b) => Buffer.from(b).toString('hex');

export class Refused extends Error {}
const refuse = (why) => { throw new Refused(why); };

// --- identities -----------------------------------------------------------
// On chain an identity is its account: the 20-byte address left-padded to 32 bytes.
// Here the address is the tail of SHA-256(name), so the tests need no chain.
export function newIdentity(name) {
  const id = cat(new Uint8Array(12), sha256(enc.encode(name)).slice(12));
  return { name, id, sign: ml_dsa87.keygen(), seal: qs.generateSealKeys() };
}

/** Exactly FrankEpochs.bindingMessage: tag, EVM chain id, contract, owner, epoch id, expiry, key. */
export const bindingMessage = (ownerId, epochId, expiresAt, publicKey) =>
  cat(TAG_BIND, u64(EVM_CHAIN_ID), EPOCHS_CONTRACT, ownerId, u32(epochId), u64(expiresAt), publicKey);

// The long-term key binds a short-lived signing key to [epochId, expiresAt].
export function newEpoch(owner, epochId, expiresAt) {
  const seed = randomBytes(32);
  const key = ml_dsa87.keygen(seed);
  const msg = bindingMessage(owner.id, epochId, expiresAt, key.publicKey);
  return { epochId, expiresAt, seed, key, binding: ml_dsa87.sign(msg, owner.sign.secretKey) };
}

// --- sending --------------------------------------------------------------
export const commit = (kf, m) => sha256(cat(TAG_COMMIT, kf, m));
const signBytes = (C, envHash, recipientId, prevHash, epochId) => cat(TAG_SIGN, C, envHash, recipientId, prevHash, u32(epochId));
export const messageHash = (C, envHash) => sha256(cat(C, envHash));

function payload(kf, m) {
  return cat(kf, m);
}

export function frank({ sender, epoch, recipient, text, prevHash = GENESIS, sealedText }) {
  const m = enc.encode(text);
  const kf = randomBytes(32);
  const C = commit(kf, m);
  // `sealedText` lets a test build a dishonest sender who commits to one text and seals another.
  const inner = sealedText === undefined ? m : enc.encode(sealedText);
  const envelope = qs.seal({ chainId: CHAIN_ID, purpose: PURPOSE, recipients: [qs.recipientOf(recipient.seal)], plaintext: payload(kf, inner), mode: 'hybrid' });
  const envHash = sha256(envelope);
  const sig = ml_dsa87.sign(signBytes(C, envHash, recipient.id, prevHash, epoch.epochId), epoch.key.secretKey);
  return { envelope, C, sig, prevHash, epochId: epoch.epochId, senderId: sender.id, recipientId: recipient.id };
}

// --- receiving (the recipient's browser) ----------------------------------
export function open(post, recipient, epochOf, ownerPub) {
  const pt = qs.open({ chainId: CHAIN_ID, purpose: PURPOSE, envelope: post.envelope, keys: recipient.seal });
  const kf = pt.slice(0, 32);
  const m = pt.slice(32);
  if (!eq(commit(kf, m), post.C)) refuse('envelope does not open to the committed message');
  checkSignature(post, epochOf(post.epochId), ownerPub);
  return { kf, text: new TextDecoder().decode(m) };
}

function checkSignature(post, epoch, ownerPub) {
  if (!epoch) refuse('no epoch key published for this epoch');
  const bind = bindingMessage(post.senderId, epoch.epochId, epoch.expiresAt, epoch.publicKey);
  if (!ml_dsa87.verify(epoch.binding, bind, ownerPub)) refuse('epoch key is not bound to the sender');
  const bytes = signBytes(post.C, sha256(post.envelope), post.recipientId, post.prevHash, post.epochId);
  if (!ml_dsa87.verify(post.sig, bytes, epoch.publicKey)) refuse('sender signature does not verify');
}

// --- reporting (what the contract checks) ---------------------------------
// A report is a run of consecutive messages from one conversation.
// `now` is the block height the report lands at.
export function verifyReport({ items, epochOf, ownerPub, now }) {
  if (items.length === 0) refuse('empty report');
  for (let i = 0; i < items.length; i++) {
    const { post, kf, text } = items[i];
    const epoch = epochOf(post.epochId);
    if (epoch && now > epoch.expiresAt) refuse(`message ${i + 1}: reported after its epoch expired at ${epoch.expiresAt}`);
    if (!eq(commit(kf, enc.encode(text)), post.C)) refuse(`message ${i + 1}: text does not match the sender's commitment`);
    checkSignature(post, epoch, ownerPub);
    if (i > 0) {
      const prev = items[i - 1].post;
      if (!eq(post.prevHash, messageHash(prev.C, sha256(prev.envelope)))) refuse(`message ${i + 1}: does not follow message ${i} in the conversation`);
    }
  }
  return `VERIFIED ${items.length} message(s) from ${hex(items[0].post.senderId).slice(0, 8)}…`;
}

// Sealed report: the moderator gets (kf, text) sealed to its registered key;
// the chain sees only the post and checks the signature part.
export function sealReport(items, moderator) {
  const body = enc.encode(JSON.stringify(items.map(({ kf, text }) => ({ kf: hex(kf), text }))));
  return qs.seal({ chainId: CHAIN_ID, purpose: 'frank-report', recipients: [qs.recipientOf(moderator.seal)], plaintext: body, mode: 'hybrid' });
}
export function openReport(sealed, moderator) {
  const body = JSON.parse(new TextDecoder().decode(qs.open({ chainId: CHAIN_ID, purpose: 'frank-report', envelope: sealed, keys: moderator.seal })));
  return body.map(({ kf, text }) => ({ kf: Uint8Array.from(Buffer.from(kf, 'hex')), text }));
}

// After expiry the sender publishes the 32-byte seed of the epoch key. From then on anyone
// can produce a frank that verifies, so an old message proves nothing off chain.
export function forgeWithPublishedKey({ epochSeed, epochId, senderId, recipient, text, prevHash = GENESIS }) {
  const m = enc.encode(text);
  const kf = randomBytes(32);
  const C = commit(kf, m);
  const envelope = qs.seal({ chainId: CHAIN_ID, purpose: PURPOSE, recipients: [qs.recipientOf(recipient.seal)], plaintext: payload(kf, m), mode: 'hybrid' });
  const sig = ml_dsa87.sign(signBytes(C, sha256(envelope), recipient.id, prevHash, epochId), ml_dsa87.keygen(epochSeed).secretKey);
  return { post: { envelope, C, sig, prevHash, epochId, senderId, recipientId: recipient.id }, kf, text };
}
