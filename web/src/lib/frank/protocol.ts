// Frank franking protocol, browser build. Same rules and byte formats as
// experiments/01-franking/frank.mjs (see docs/PROTOCOL.md); the console runs these
// functions directly, so every verdict it shows is computed, not displayed.
import * as qs from "@qorechain/qoreseal";
import { ml_dsa87 } from "@noble/post-quantum/ml-dsa.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { DEPLOYMENT } from "./deployment.ts";

export const CHAIN_ID = "qorechain-diana";
export const PURPOSE = "frank-message";
const REPORT_PURPOSE = "frank-report";
const enc = new TextEncoder();
const dec = new TextDecoder();
const TAG_COMMIT = enc.encode("frank-v1/commit");
const TAG_SIGN = enc.encode("frank-v1/sign");
const TAG_BIND = enc.encode("frank-v1/epoch");
export const GENESIS = new Uint8Array(32);

export type Bytes = Uint8Array;

export const cat = (...xs: Bytes[]): Bytes => {
  const out = new Uint8Array(xs.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of xs) {
    out.set(x, o);
    o += x.length;
  }
  return out;
};
const u32 = (n: number): Bytes => new Uint8Array([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const u64 = (n: number): Bytes => cat(u32(Math.floor(n / 2 ** 32)), u32(n >>> 0));
export const eq = (a: Bytes, b: Bytes): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
export const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
export const toHex = (b: Bytes): string => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export const fromHex = (h: string): Bytes => new Uint8Array((h.match(/../g) ?? []).map((x) => parseInt(x, 16)));
export const short = (b: Bytes | string): string => {
  const h = typeof b === "string" ? b : toHex(b);
  return `${h.slice(0, 6)}…${h.slice(-4)}`;
};

export class Refused extends Error {}
const refuse = (why: string): never => {
  throw new Refused(why);
};

// --- identities and epochs ---------------------------------------------------

/**
 * An identity is a QoreChain account. Its id is the account's 20-byte EVM address,
 * left-padded to 32 bytes, and its long-term ML-DSA-87 key is the one the chain's
 * PQC registry holds for that account.
 */
export type Identity = {
  name: string;
  address: string;
  id: Bytes;
  signPub: Bytes;
  signSecret: Bytes;
  seal: qs.SealKeyPair;
};

export const idOf = (address: string): Bytes => cat(new Uint8Array(12), fromHex(address.replace(/^0x/, "").toLowerCase()));
export const addressOf = (id: Bytes): string => `0x${toHex(id.slice(12))}`;

export function makeIdentity(args: { name: string; address: string; signPub: Bytes; signSecret: Bytes; sealSeed?: Bytes }): Identity {
  const { name, address, signPub, signSecret, sealSeed } = args;
  return { name, address: address.toLowerCase(), id: idOf(address), signPub, signSecret, seal: sealSeed ? qs.sealKeysFromSeed(sealSeed) : qs.generateSealKeys() };
}

/** An identity that is not on chain, for tests: its address is the tail of SHA-256(name). */
export function newIdentity(name: string, signSeed: Bytes = random(32), sealSeed?: Bytes): Identity {
  const sign = ml_dsa87.keygen(signSeed);
  return makeIdentity({ name, address: `0x${toHex(sha256(enc.encode(name)).slice(12))}`, signPub: sign.publicKey, signSecret: sign.secretKey, ...(sealSeed ? { sealSeed } : {}) });
}

/** What the epochs contract stores for one epoch. */
export type EpochRecord = { epochId: number; expiresAt: number; publicKey: Bytes; binding: Bytes; seed?: Bytes | undefined };
export type Epoch = EpochRecord & { seed: Bytes; secretKey: Bytes };

/** Exactly `FrankEpochs.bindingMessage`: the tag, chain id, contract, owner, epoch id, expiry and key. */
export const bindingMessage = (ownerId: Bytes, epochId: number, expiresAt: number, publicKey: Bytes): Bytes =>
  cat(TAG_BIND, u64(DEPLOYMENT.evmChainId), fromHex(DEPLOYMENT.FrankEpochs.address.slice(2)), ownerId, u32(epochId), u64(expiresAt), publicKey);

export function newEpoch(owner: Identity, epochId: number, expiresAt: number, seed: Bytes = random(32)): Epoch {
  const key = ml_dsa87.keygen(seed);
  const msg = bindingMessage(owner.id, epochId, expiresAt, key.publicKey);
  return { epochId, expiresAt, seed, publicKey: key.publicKey, secretKey: key.secretKey, binding: ml_dsa87.sign(msg, owner.signSecret) };
}

/** The public half of an epoch, as the epochs contract holds it (seed only once published). */
export const publicEpoch = (e: Epoch, published: boolean): EpochRecord => ({
  epochId: e.epochId,
  expiresAt: e.expiresAt,
  publicKey: e.publicKey,
  binding: e.binding,
  seed: published ? e.seed : undefined,
});

// --- sending -----------------------------------------------------------------

export const commit = (kf: Bytes, m: Bytes): Bytes => sha256(cat(TAG_COMMIT, kf, m));
export const signBytes = (C: Bytes, envHash: Bytes, recipientId: Bytes, prevHash: Bytes, epochId: number) =>
  cat(TAG_SIGN, C, envHash, recipientId, prevHash, u32(epochId));
export const messageHash = (C: Bytes, envHash: Bytes): Bytes => sha256(cat(C, envHash));

export type Post = {
  envelope: Bytes;
  /** Set when only the envelope's hash is known (a report read back from the chain). */
  envHash?: Bytes;
  C: Bytes;
  sig: Bytes;
  prevHash: Bytes;
  epochId: number;
  senderId: Bytes;
  recipientId: Bytes;
};

export const sha256Of = (x: Bytes): Bytes => sha256(x);
export const envHashOf = (p: Post): Bytes => p.envHash ?? sha256(p.envelope);
export const postHash = (p: Post): Bytes => messageHash(p.C, envHashOf(p));

export function frank(args: {
  sender: Identity;
  epoch: Epoch;
  recipient: Identity;
  text: string;
  prevHash?: Bytes;
  /** Seal this text instead of the committed one (a dishonest sender, for the attack drills). */
  sealedText?: string;
}): Post {
  const { sender, epoch, recipient, text, prevHash = GENESIS, sealedText } = args;
  const m = enc.encode(text);
  const kf = random(32);
  const C = commit(kf, m);
  const inner = sealedText === undefined ? m : enc.encode(sealedText);
  const envelope = qs.seal({
    chainId: CHAIN_ID,
    purpose: PURPOSE,
    recipients: [qs.recipientOf(recipient.seal)],
    plaintext: cat(kf, inner),
    mode: "hybrid",
  });
  const sig = ml_dsa87.sign(signBytes(C, sha256(envelope), recipient.id, prevHash, epoch.epochId), epoch.secretKey);
  return { envelope, C, sig, prevHash, epochId: epoch.epochId, senderId: sender.id, recipientId: recipient.id };
}

// --- receiving ---------------------------------------------------------------

export type EpochLookup = (senderId: Bytes, epochId: number) => EpochRecord | undefined;

function checkSignature(post: Post, epoch: EpochRecord | undefined, ownerPub: Bytes): void {
  if (!epoch) refuse("no epoch key published for this epoch");
  const e = epoch as EpochRecord;
  const bind = bindingMessage(post.senderId, e.epochId, e.expiresAt, e.publicKey);
  if (!ml_dsa87.verify(e.binding, bind, ownerPub)) refuse("epoch key is not bound to the sender");
  const bytes = signBytes(post.C, envHashOf(post), post.recipientId, post.prevHash, post.epochId);
  if (!ml_dsa87.verify(post.sig, bytes, e.publicKey)) refuse("sender signature does not verify");
}

export type Opened = { kf: Bytes; text: string };

export function open(post: Post, recipient: Identity, epochOf: EpochLookup, ownerPub: Bytes): Opened {
  const pt = qs.open({ chainId: CHAIN_ID, purpose: PURPOSE, envelope: post.envelope, keys: recipient.seal });
  const kf = pt.slice(0, 32);
  const m = pt.slice(32);
  if (!eq(commit(kf, m), post.C)) refuse("envelope does not open to the committed message");
  checkSignature(post, epochOf(post.senderId, post.epochId), ownerPub);
  return { kf, text: dec.decode(m) };
}

// --- reporting ---------------------------------------------------------------

export type ReportItem = { post: Post; kf: Bytes; text: string };

/** Every check `FrankReports` runs, in order. Throws `Refused` with the reason the contract would revert with. */
export function verifyReport(args: { items: ReportItem[]; epochOf: EpochLookup; ownerPub: Bytes; now: number }): number {
  const { items, epochOf, ownerPub, now } = args;
  if (items.length === 0) refuse("empty report");
  items.forEach(({ post, kf, text }, i) => {
    const epoch = epochOf(post.senderId, post.epochId);
    if (epoch && now > epoch.expiresAt) refuse(`message ${i + 1}: reported after its epoch expired at block ${epoch.expiresAt}`);
    if (!eq(commit(kf, enc.encode(text)), post.C)) refuse(`message ${i + 1}: text does not match the sender's commitment`);
    checkSignature(post, epoch, ownerPub);
    if (i > 0) {
      const prev = items[i - 1]!.post;
      if (!eq(post.prevHash, postHash(prev))) refuse(`message ${i + 1}: does not follow message ${i} in the conversation`);
    }
  });
  return items.length;
}

/** Sealed report: the moderator gets the openings sealed to its key; the chain sees only the posts. */
export function sealReport(items: ReportItem[], moderator: Identity): Bytes {
  const body = enc.encode(JSON.stringify(items.map(({ kf, text }) => ({ kf: toHex(kf), text }))));
  return qs.seal({ chainId: CHAIN_ID, purpose: REPORT_PURPOSE, recipients: [qs.recipientOf(moderator.seal)], plaintext: body, mode: "hybrid" });
}

export function openReport(sealed: Bytes, moderator: Identity): Opened[] {
  const body = JSON.parse(dec.decode(qs.open({ chainId: CHAIN_ID, purpose: REPORT_PURPOSE, envelope: sealed, keys: moderator.seal }))) as {
    kf: string;
    text: string;
  }[];
  return body.map(({ kf, text }) => ({ kf: fromHex(kf), text }));
}

/** After the seed is published, anyone can sign in that epoch. */
export function forgeWithSeed(args: { seed: Bytes; epochId: number; senderId: Bytes; recipient: Identity; text: string }): ReportItem {
  const { seed, epochId, senderId, recipient, text } = args;
  const m = enc.encode(text);
  const kf = random(32);
  const C = commit(kf, m);
  const envelope = qs.seal({ chainId: CHAIN_ID, purpose: PURPOSE, recipients: [qs.recipientOf(recipient.seal)], plaintext: cat(kf, m), mode: "hybrid" });
  const sig = ml_dsa87.sign(signBytes(C, sha256(envelope), recipient.id, GENESIS, epochId), ml_dsa87.keygen(seed).secretKey);
  return { post: { envelope, C, sig, prevHash: GENESIS, epochId, senderId, recipientId: recipient.id }, kf, text };
}

/** Checks that a published seed really derives the registered epoch key. */
export const seedMatches = (seed: Bytes, publicKey: Bytes): boolean => eq(ml_dsa87.keygen(seed).publicKey, publicKey);

export const SIZES = { mldsaSig: 4627, mldsaPub: 2592 } as const;

// --- delivery ------------------------------------------------------------------------
// A post travels to its recipient inside a second QoreSeal envelope, so the chain sees
// only who wrote to whom. Layout (all lengths big-endian):
//   u32 epochId ‖ 32 C ‖ 32 prevHash ‖ 32 senderId ‖ 32 recipientId ‖ u16 sigLen ‖ sig ‖ envelope
const DELIVERY_PURPOSE = "frank-delivery";

export function encodePost(p: Post): Bytes {
  const sigLen = new Uint8Array([p.sig.length >> 8, p.sig.length & 255]);
  return cat(u32(p.epochId), p.C, p.prevHash, p.senderId, p.recipientId, sigLen, p.sig, p.envelope);
}

export function decodePost(b: Bytes): Post {
  if (b.length < 4 + 32 * 4 + 2) throw new Error("delivery too short");
  const epochId = ((b[0]! << 24) | (b[1]! << 16) | (b[2]! << 8) | b[3]!) >>> 0;
  let o = 4;
  const take = (n: number) => {
    const out = b.slice(o, o + n);
    if (out.length !== n) throw new Error("delivery truncated");
    o += n;
    return out;
  };
  const C = take(32);
  const prevHash = take(32);
  const senderId = take(32);
  const recipientId = take(32);
  const sigLen = (b[o]! << 8) | b[o + 1]!;
  o += 2;
  const sig = take(sigLen);
  return { epochId, C, prevHash, senderId, recipientId, sig, envelope: b.slice(o) };
}

/** Seals a whole post to the recipient for delivery; X25519 key is read from FrankMailbox. */
export function sealDelivery(p: Post, recipient: { mlkemPublicKey: Bytes; x25519PublicKey: Bytes }): Bytes {
  return qs.seal({ chainId: CHAIN_ID, purpose: DELIVERY_PURPOSE, recipients: [recipient], plaintext: encodePost(p), mode: "hybrid" });
}

export function openDelivery(sealed: Bytes, me: Identity): Post {
  return decodePost(qs.open({ chainId: CHAIN_ID, purpose: DELIVERY_PURPOSE, envelope: sealed, keys: me.seal }));
}
