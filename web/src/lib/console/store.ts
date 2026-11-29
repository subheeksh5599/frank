"use client";

// Console state. Everything cryptographic is computed by src/lib/lue/protocol.ts in
// this browser; keys and messages live in localStorage on this device only. The
// block height is read live from the QoreChain testnet and is what decides whether
// a report lands inside its epoch's window.
import { create } from "zustand";
import * as L from "@/lib/lue/protocol";

export const REST = "https://api-testnet.qore.host";
const STORAGE_KEY = "lue-console-v1";

// --- persisted shapes (hex strings) -------------------------------------------

type StoredIdentity = { name: string; signSeed: string; sealSeed: string };
type StoredEpoch = { owner: string; epochId: number; expiresAt: number; seed: string; binding: string; published: boolean; registeredAt: number };
type StoredPost = { envelope: string; C: string; sig: string; prevHash: string; epochId: number; senderId: string; recipientId: string };
export type StoredMessage = { id: string; from: string; to: string; post: StoredPost; sentAt: number; dishonest: boolean };

export type Tamper = "none" | "edit" | "drop" | "reorder" | "reroute" | "move-signature" | "forged";
export type ReportMode = "public" | "sealed";
export type StoredReport = {
  id: string;
  reporter: string;
  sender: string;
  mode: ReportMode;
  moderator: string | null;
  tamper: Tamper;
  messageIds: string[];
  /** Exactly what was submitted, so the moderator can re-run the check. */
  items: { post: StoredPost; kf: string; text: string }[];
  sealed: string | null;
  block: number;
  ok: boolean;
  reason: string;
  at: number;
};
export type LogEntry = { at: number; kind: "keys" | "epoch" | "send" | "open" | "report" | "moderate" | "seed"; ok: boolean; text: string };

type Persisted = { identities: StoredIdentity[]; epochs: StoredEpoch[]; messages: StoredMessage[]; reports: StoredReport[]; log: LogEntry[] };

export type Chain = {
  height: number | null;
  time: string | null;
  chainId: string | null;
  blockSeconds: number | null;
  pqc: { hybrid: string; primary: boolean; algo: string } | null;
  error: string | null;
};

// --- (de)serialisation ------------------------------------------------------------

const h = L.toHex;
const b = L.fromHex;
const toStoredPost = (p: L.Post): StoredPost => ({
  envelope: h(p.envelope),
  C: h(p.C),
  sig: h(p.sig),
  prevHash: h(p.prevHash),
  epochId: p.epochId,
  senderId: h(p.senderId),
  recipientId: h(p.recipientId),
});
export const fromStoredPost = (p: StoredPost): L.Post => ({
  envelope: b(p.envelope),
  C: b(p.C),
  sig: b(p.sig),
  prevHash: b(p.prevHash),
  epochId: p.epochId,
  senderId: b(p.senderId),
  recipientId: b(p.recipientId),
});

const identityCache = new Map<string, L.Identity>();
export function identity(stored: StoredIdentity): L.Identity {
  const hit = identityCache.get(stored.name);
  if (hit && L.toHex(hit.signSeed) === stored.signSeed) return hit;
  const made = L.newIdentity(stored.name, b(stored.signSeed), b(stored.sealSeed));
  identityCache.set(stored.name, made);
  return made;
}

const uid = () => L.toHex(L.random(6));

function load(): Persisted {
  const empty: Persisted = { identities: [], epochs: [], messages: [], reports: [], log: [] };
  if (typeof window === "undefined") return empty;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? { ...empty, ...(JSON.parse(raw) as Persisted) } : empty;
  } catch {
    return empty;
  }
}

// --- the store ------------------------------------------------------------------------

type State = Persisted & {
  hydrated: boolean;
  chain: Chain;
  hydrate: () => void;
  refreshChain: () => Promise<void>;
  addIdentity: (name: string) => void;
  removeAll: () => void;
  quickStart: () => Promise<void>;
  registerEpoch: (owner: string, blocks: number) => StoredEpoch;
  publishSeed: (owner: string, epochId: number) => void;
  send: (args: { from: string; to: string; text: string; dishonestText?: string }) => StoredMessage;
  openMessage: (m: StoredMessage) => { ok: true; text: string; kf: L.Bytes } | { ok: false; reason: string };
  report: (args: { reporter: string; messageIds: string[]; mode: ReportMode; moderator: string | null; tamper: Tamper; forgedText?: string }) => StoredReport;
  moderate: (r: StoredReport, moderator: string) => { ok: boolean; reason: string; texts: string[] };
};

const save = (s: Persisted) => {
  if (typeof window === "undefined") return;
  const { identities, epochs, messages, reports, log } = s;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ identities, epochs, messages, reports, log: log.slice(0, 200) }));
};

export const useConsole = create<State>((set, get) => {
  const commit = (patch: Partial<Persisted>, entry?: Omit<LogEntry, "at">) => {
    const next = { ...get(), ...patch };
    if (entry) next.log = [{ ...entry, at: Date.now() }, ...get().log].slice(0, 200);
    set(next);
    save(next);
  };

  const requireHeight = (): number => {
    const height = get().chain.height;
    if (height === null) throw new Error("Waiting for the testnet block height. Check your connection and try again.");
    return height;
  };

  const findIdentity = (name: string): L.Identity => {
    const stored = get().identities.find((i) => i.name === name);
    if (!stored) throw new Error(`No identity named ${name}`);
    return identity(stored);
  };

  /** The epochs contract's view: public key, expiry, binding, and the seed only once published. */
  const epochOf: L.EpochLookup = (senderId, epochId) => {
    const owner = get().identities.find((i) => identity(i).id && L.eq(identity(i).id, senderId));
    if (!owner) return undefined;
    const e = get().epochs.find((x) => x.owner === owner.name && x.epochId === epochId);
    if (!e) return undefined;
    const key = L.newEpoch(identity(owner), e.epochId, e.expiresAt, b(e.seed));
    return { epochId: e.epochId, expiresAt: e.expiresAt, publicKey: key.publicKey, binding: b(e.binding), seed: e.published ? b(e.seed) : undefined };
  };

  const liveEpoch = (owner: string): StoredEpoch | undefined => {
    const height = get().chain.height ?? 0;
    return get()
      .epochs.filter((e) => e.owner === owner && e.expiresAt >= height && !e.published)
      .sort((x, y) => y.epochId - x.epochId)[0];
  };

  return {
    identities: [],
    epochs: [],
    messages: [],
    reports: [],
    log: [],
    hydrated: false,
    chain: { height: null, time: null, chainId: null, blockSeconds: null, pqc: null, error: null },

    hydrate: () => {
      if (get().hydrated) return;
      set({ ...load(), hydrated: true });
    },

    refreshChain: async () => {
      try {
        const [blockRes, pqcRes] = await Promise.all([
          fetch(`${REST}/cosmos/base/tendermint/v1beta1/blocks/latest`, { cache: "no-store" }),
          get().chain.pqc ? Promise.resolve(null) : fetch(`${REST}/qorechain/pqc/v1/params`, { cache: "no-store" }),
        ]);
        if (!blockRes.ok) throw new Error(`block height request failed (${blockRes.status})`);
        const block = (await blockRes.json()) as { block: { header: { height: string; time: string; chain_id: string } } };
        const height = Number(block.block.header.height);
        const time = block.block.header.time;
        const prev = get().chain;
        let blockSeconds = prev.blockSeconds;
        if (prev.height !== null && prev.time && height > prev.height) {
          const secs = (Date.parse(time) - Date.parse(prev.time)) / 1000 / (height - prev.height);
          if (secs > 0) blockSeconds = blockSeconds === null ? secs : blockSeconds * 0.7 + secs * 0.3;
        } else if (blockSeconds === null && height > 100) {
          // First load: measure the rate over the last 100 real blocks instead of waiting for a second poll.
          try {
            const older = await fetch(`${REST}/cosmos/base/tendermint/v1beta1/blocks/${height - 100}`, { cache: "no-store" });
            if (older.ok) {
              const o = (await older.json()) as { block: { header: { time: string } } };
              const secs = (Date.parse(time) - Date.parse(o.block.header.time)) / 1000 / 100;
              if (secs > 0) blockSeconds = secs;
            }
          } catch {
            // The rate is a nicety; the next poll measures it anyway.
          }
        }
        let pqc = prev.pqc;
        if (pqcRes && pqcRes.ok) {
          const p = (await pqcRes.json()) as { params: { hybrid_signature_mode_name: string; pqc_primary: boolean; default_signature_algo_name: string } };
          pqc = { hybrid: p.params.hybrid_signature_mode_name, primary: p.params.pqc_primary, algo: p.params.default_signature_algo_name };
        }
        set({ chain: { height, time, chainId: block.block.header.chain_id, blockSeconds, pqc, error: null } });
      } catch (error) {
        set({ chain: { ...get().chain, error: error instanceof Error ? error.message : String(error) } });
      }
    },

    addIdentity: (raw) => {
      const name = raw.trim().toLowerCase();
      if (!/^[a-z][a-z0-9-]{1,23}$/.test(name)) throw new Error("Use 2-24 letters, digits or dashes, starting with a letter.");
      if (get().identities.some((i) => i.name === name)) throw new Error(`${name} already exists on this device.`);
      const made = L.newIdentity(name);
      identityCache.set(name, made);
      commit(
        { identities: [...get().identities, { name, signSeed: h(made.signSeed), sealSeed: h(made.seal.seed) }] },
        { kind: "keys", ok: true, text: `${name}: ML-DSA-87 signing key and ML-KEM-1024 + X25519 sealing keys made in this browser` },
      );
    },

    removeAll: () => {
      identityCache.clear();
      commit({ identities: [], epochs: [], messages: [], reports: [], log: [] });
    },

    quickStart: async () => {
      if (get().chain.height === null) await get().refreshChain();
      requireHeight();
      for (const name of ["alice", "bob", "moderator"]) if (!get().identities.some((i) => i.name === name)) get().addIdentity(name);
      if (!liveEpoch("alice")) get().registerEpoch("alice", 600);
    },

    registerEpoch: (owner, blocks) => {
      const height = requireHeight();
      if (!Number.isInteger(blocks) || blocks < 10) throw new Error("An epoch must last at least 10 blocks.");
      const id = findIdentity(owner);
      const epochId = Math.max(0, ...get().epochs.filter((e) => e.owner === owner).map((e) => e.epochId)) + 1;
      const epoch = L.newEpoch(id, epochId, height + blocks);
      const stored: StoredEpoch = { owner, epochId, expiresAt: epoch.expiresAt, seed: h(epoch.seed), binding: h(epoch.binding), published: false, registeredAt: height };
      commit(
        { epochs: [...get().epochs, stored] },
        { kind: "epoch", ok: true, text: `${owner}: epoch ${epochId} bound by the long-term key, reports accepted until block ${stored.expiresAt}` },
      );
      return stored;
    },

    publishSeed: (owner, epochId) => {
      const height = requireHeight();
      const e = get().epochs.find((x) => x.owner === owner && x.epochId === epochId);
      if (!e) throw new Error("No such epoch.");
      if (height <= e.expiresAt) throw new Error(`Epoch ${epochId} is open until block ${e.expiresAt}; the seed can be published after that.`);
      commit(
        { epochs: get().epochs.map((x) => (x === e ? { ...x, published: true } : x)) },
        { kind: "seed", ok: true, text: `${owner}: seed of epoch ${epochId} published at block ${height}; anyone can now sign in that epoch` },
      );
    },

    send: ({ from, to, text, dishonestText }) => {
      if (!text.trim()) throw new Error("Write a message first.");
      if (from === to) throw new Error("Pick two different people.");
      const sender = findIdentity(from);
      const recipient = findIdentity(to);
      const live = liveEpoch(from);
      if (!live) throw new Error(`${from} has no open epoch. Register one on the Keys page first.`);
      const epoch = L.newEpoch(sender, live.epochId, live.expiresAt, b(live.seed));
      const thread = get().messages.filter((m) => m.from === from && m.to === to);
      const last = thread[thread.length - 1];
      const prevHash = last ? L.postHash(fromStoredPost(last.post)) : L.GENESIS;
      const post = L.frank({ sender, epoch: { ...epoch, binding: b(live.binding) }, recipient, text, prevHash, ...(dishonestText ? { sealedText: dishonestText } : {}) });
      const msg: StoredMessage = { id: uid(), from, to, post: toStoredPost(post), sentAt: get().chain.height ?? 0, dishonest: Boolean(dishonestText) };
      commit(
        { messages: [...get().messages, msg] },
        { kind: "send", ok: true, text: `${from} → ${to}: sealed ${post.envelope.length.toLocaleString()} bytes, signed in epoch ${live.epochId}` },
      );
      return msg;
    },

    openMessage: (m) => {
      try {
        const recipient = findIdentity(m.to);
        const ownerPub = findIdentity(m.from).signPub;
        const opened = L.open(fromStoredPost(m.post), recipient, epochOf, ownerPub);
        return { ok: true, text: opened.text, kf: opened.kf };
      } catch (error) {
        return { ok: false, reason: error instanceof Error ? error.message : String(error) };
      }
    },

    report: ({ reporter, messageIds, mode, moderator, tamper, forgedText }) => {
      const height = requireHeight();
      const chosen = messageIds.map((id) => get().messages.find((m) => m.id === id)).filter((m): m is StoredMessage => Boolean(m));
      if (tamper !== "forged" && chosen.length === 0) throw new Error("Pick at least one message.");
      const sender = tamper === "forged" ? (chosen[0]?.from ?? "alice") : chosen[0]!.from;
      if (mode === "sealed" && !moderator) throw new Error("Pick a moderator for a sealed report.");
      let items: L.ReportItem[] = [];
      for (const m of chosen) {
        const opened = get().openMessage(m);
        if (!opened.ok) throw new Error(`Message ${m.id} does not open for ${m.to}: ${opened.reason}`);
        items.push({ post: fromStoredPost(m.post), kf: opened.kf, text: opened.text });
      }
      const me = findIdentity(reporter);
      switch (tamper) {
        case "edit": {
          const first = items[0]!;
          const words = first.text.split(" ");
          words[words.length - 1] = words.length > 1 ? "nothing." : `${first.text} (edited)`;
          items[0] = { ...first, text: words.join(" ") };
          break;
        }
        case "drop":
          if (items.length < 3) throw new Error("Pick at least three consecutive messages to drop the middle one.");
          items = [items[0]!, ...items.slice(2)];
          break;
        case "reorder":
          if (items.length < 2) throw new Error("Pick at least two messages to reorder.");
          items = [items[1]!, items[0]!, ...items.slice(2)];
          break;
        case "reroute": {
          const other = get().identities.find((i) => i.name !== reporter && i.name !== sender);
          if (!other) throw new Error("Make a third identity to reroute to.");
          items[0] = { ...items[0]!, post: { ...items[0]!.post, recipientId: identity(other).id } };
          break;
        }
        case "move-signature": {
          const decoy = L.frank({ sender: findIdentity(sender), epoch: L.newEpoch(findIdentity(sender), 0, 0), recipient: me, text: "decoy" });
          items[0] = { ...items[0]!, post: { ...items[0]!.post, envelope: decoy.envelope } };
          break;
        }
        case "forged": {
          const published = get().epochs.find((e) => e.owner === sender && e.published);
          if (!published) throw new Error(`${sender} has no published seed yet. Publish one on the Keys page after an epoch closes.`);
          items = [L.forgeWithSeed({ seed: b(published.seed), epochId: published.epochId, senderId: findIdentity(sender).id, recipient: me, text: forgedText?.trim() || `${sender} never wrote this.` })];
          break;
        }
        default:
          break;
      }
      let ok = true;
      let reason: string;
      try {
        const n = L.verifyReport({ items, epochOf, ownerPub: findIdentity(sender).signPub, now: height });
        reason = `${n} message${n === 1 ? "" : "s"} from ${sender} verified at block ${height}`;
      } catch (error) {
        ok = false;
        reason = error instanceof Error ? error.message : String(error);
      }
      const sealed = ok && mode === "sealed" && moderator ? h(L.sealReport(items, findIdentity(moderator))) : null;
      const rec: StoredReport = {
        id: uid(),
        reporter,
        sender,
        mode,
        moderator: mode === "sealed" ? moderator : null,
        tamper,
        messageIds,
        items: items.map((i) => ({ post: toStoredPost(i.post), kf: h(i.kf), text: mode === "sealed" ? "" : i.text })),
        sealed,
        block: height,
        ok,
        reason,
        at: Date.now(),
      };
      commit({ reports: [rec, ...get().reports] }, { kind: "report", ok, text: `${reporter} reported ${sender} (${mode}${tamper === "none" ? "" : `, ${tamper}`}): ${ok ? "recorded" : `refused: ${reason}`}` });
      return rec;
    },

    moderate: (r, moderator) => {
      try {
        if (!r.sealed) throw new Error("This report is not sealed.");
        if (r.moderator !== moderator) throw new Error(`This report is sealed to ${r.moderator}, not ${moderator}.`);
        const opened = L.openReport(b(r.sealed), findIdentity(moderator));
        const items = opened.map((o, i) => ({ post: fromStoredPost(r.items[i]!.post), ...o }));
        L.verifyReport({ items, epochOf, ownerPub: findIdentity(r.sender).signPub, now: r.block });
        commit({}, { kind: "moderate", ok: true, text: `${moderator} opened report ${r.id} and re-checked ${items.length} message(s)` });
        return { ok: true, reason: "Commitments, signatures and order all check out.", texts: items.map((i) => i.text) };
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        commit({}, { kind: "moderate", ok: false, text: `${moderator} could not open report ${r.id}: ${reason}` });
        return { ok: false, reason, texts: [] };
      }
    },
  };
});

export const TAMPERS: { value: Tamper; label: string; hint: string }[] = [
  { value: "none", label: "Honest report", hint: "Submit exactly what you received." },
  { value: "edit", label: "Edit a word", hint: "Change the last word of the first message." },
  { value: "drop", label: "Drop the middle message", hint: "Needs three consecutive messages." },
  { value: "reorder", label: "Swap the first two", hint: "Needs two consecutive messages." },
  { value: "reroute", label: "Claim it was sent to someone else", hint: "Swap the recipient on the first message." },
  { value: "move-signature", label: "Move the signature to another envelope", hint: "Keep the signature, swap the envelope." },
  { value: "forged", label: "Forge with the published seed", hint: "Only after the sender has published an epoch seed." },
];
