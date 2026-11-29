"use client";

// Console state. Keys live in this browser (localStorage, testnet only) and every
// identity is a real QoreChain testnet account: its ML-DSA-87 key is registered in
// the chain's PQC registry, epochs are registered with the FrankEpochs contract, and
// reports are filed with FrankReports. Sealing, franking and opening run here, in
// src/lib/frank/protocol.ts; the chain decides every report.
import { create } from "zustand";
import { generatePqcRecoveryCode } from "@qorechain/sdk";
import * as L from "@/lib/frank/protocol";
import * as C from "@/lib/console/chain";
import { DEPLOYMENT } from "@/lib/frank/deployment";

export const REST = DEPLOYMENT.rest;
const STORAGE_KEY = "frank-console-v2";

// --- persisted shapes (hex strings) -------------------------------------------

type StoredIdentity = { name: string; key: `0x${string}`; recoveryCode: string; sealSeed: string; evm: string; cosmos: string };
type StoredEpoch = {
  owner: string;
  epochId: number;
  expiresAt: number;
  seed: string;
  binding: string;
  published: boolean;
  registeredAt: number;
  tx: string;
  seedTx?: string;
};
type StoredPost = { envelope: string; C: string; sig: string; prevHash: string; epochId: number; senderId: string; recipientId: string };
export type StoredMessage = { id: string; from: string; to: string; post: StoredPost; sentAt: number; dishonest: boolean; tx?: string };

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
  block: number;
  ok: boolean;
  /** The chain's verdict in words. */
  reason: string;
  /** The contract's own error, e.g. CommitmentMismatch(0), when it refused. */
  chainError: string | null;
  tx: string | null;
  gasUsed: number | null;
  at: number;
};
export type LogEntry = {
  at: number;
  kind: "keys" | "fund" | "pqc" | "kem" | "window" | "epoch" | "send" | "open" | "report" | "moderate" | "seed";
  ok: boolean;
  text: string;
  tx?: string;
};

type Persisted = { identities: StoredIdentity[]; epochs: StoredEpoch[]; messages: StoredMessage[]; reports: StoredReport[]; log: LogEntry[] };

export type Chain = {
  height: number | null;
  time: string | null;
  chainId: string | null;
  blockSeconds: number | null;
  pqc: { hybrid: string; primary: boolean; algo: string } | null;
  error: string | null;
};

export type AccountView = { uqor: bigint; pqc: C.AccountState["pqc"]; kem: C.AccountState["kem"]; mailbox: boolean; window: C.AccountState["window"]; checkedAt: number };
/** A message as its recipient found it on chain: delivered, opened and checked in this browser. */
export type Received = { tx: string; block: number; from: string; nonce: number; post: L.Post | null; result: { ok: true; text: string; kf: L.Bytes } | { ok: false; reason: string } };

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

const accounts = new Map<string, C.ChainAccount>();
const identities = new Map<string, L.Identity>();
/** Seeds this session already tried to publish automatically. */
const seedTried = new Set<string>();

async function derive(stored: StoredIdentity): Promise<void> {
  if (identities.has(stored.name) && accounts.get(stored.name)?.key === stored.key) return;
  const a = await C.deriveAccount(stored.key, stored.recoveryCode);
  accounts.set(stored.name, a);
  identities.set(stored.name, L.makeIdentity({ name: stored.name, address: a.evm, signPub: a.acc.pqc.publicKey, signSecret: a.acc.pqc.secretKey, sealSeed: b(stored.sealSeed) }));
}

const uid = () => L.toHex(L.random(6));
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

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

/** The contract's refusals, in the words the console shows. */
export function explainRefusal(e: C.ChainRefusal): string {
  const n = (i: unknown) => Number(i) + 1;
  switch (e.errorName) {
    case "CommitmentMismatch":
      return `message ${n(e.args[0])}: text does not match the sender's commitment`;
    case "SignatureInvalid":
      return `message ${n(e.args[0])}: sender signature does not verify (pqcVerify returned false)`;
    case "OutOfOrder":
      return `message ${n(e.args[0])}: does not follow message ${Number(e.args[0])} in the conversation`;
    case "NotTheRecipient":
      return `message ${n(e.args[0])} was not sent to the account filing the report`;
    case "ReportedAfterExpiry":
      return `reported after its epoch closed at block ${Number(e.args[0]).toLocaleString()}`;
    case "WrongEpochKey":
      return "that key is not the epoch key the sender registered";
    case "UnknownEpoch":
      return "the sender never registered that epoch";
    case "EmptyReport":
      return "empty report";
    case "NoPqcKey":
      return "this account has no ML-DSA-87 key in the chain's PQC registry";
    case "PossessionNotProven":
      return "the chain has no proof of possession for this account's key";
    case "BindingInvalid":
      return "the binding does not verify against the account's registered key";
    case "EpochStillOpen":
      return `the epoch is open until block ${Number(e.args[0]).toLocaleString()}`;
    default:
      return e.message;
  }
}

// --- the store ------------------------------------------------------------------------

type State = Persisted & {
  hydrated: boolean;
  chain: Chain;
  accountViews: Record<string, AccountView>;
  busy: Record<string, string>;
  chainReports: C.ChainReport[] | null;
  inboxes: Record<string, Received[]>;
  loadInbox: (name: string) => Promise<Received[]>;
  hydrate: () => Promise<void>;
  refreshChain: () => Promise<void>;
  refreshAccounts: () => Promise<void>;
  refreshReports: () => Promise<void>;
  addIdentity: (name: string) => Promise<void>;
  removeAll: () => void;
  /** Everything this browser holds, as JSON: testnet keys included. */
  exportBackup: () => string;
  importBackup: (json: string) => Promise<number>;
  prepare: (name: string) => Promise<void>;
  quickStart: () => Promise<void>;
  registerEpoch: (owner: string, blocks: number) => Promise<StoredEpoch>;
  publishSeed: (owner: string, epochId: number) => Promise<void>;
  /** Epochs held here that have closed and whose seed is not yet on chain. */
  dueSeeds: () => StoredEpoch[];
  /** Publishes every due seed once per session; failures stay listed as due. */
  publishDueSeeds: () => Promise<void>;
  send: (args: { from: string; to: string; text: string; dishonestText?: string }) => Promise<StoredMessage>;
  /** Messages a recipient can report: the ones found on chain and opened, with the post exactly as delivered. */
  reportable: (name: string) => StoredMessage[];
  openMessage: (m: StoredMessage) => { ok: true; text: string; kf: L.Bytes } | { ok: false; reason: string };
  report: (args: { reporter: string; messageIds: string[]; mode: ReportMode; moderator: string | null; tamper: Tamper; forgedText?: string }) => Promise<StoredReport>;
  moderate: (r: C.ChainReport, moderator: string) => Promise<{ ok: boolean; reason: string; texts: string[] }>;
  account: (name: string) => C.ChainAccount | undefined;
  identity: (name: string) => L.Identity | undefined;
  nameOf: (address: string) => string | null;
};

const save = (s: Persisted) => {
  if (typeof window === "undefined") return;
  const { identities: ids, epochs, messages, reports, log } = s;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ identities: ids, epochs, messages, reports, log: log.slice(0, 200) }));
};

export const useConsole = create<State>((set, get) => {
  const commit = (patch: Partial<Persisted>, entry?: Omit<LogEntry, "at">) => {
    // Never write before the saved state is loaded, or an early action would overwrite it.
    if (!get().hydrated) throw new Error("Still loading this browser's keys. Try again in a moment.");
    const next = { ...get(), ...patch };
    if (entry) next.log = [{ ...entry, at: Date.now() }, ...get().log].slice(0, 200);
    set(next);
    save(next);
  };
  const note = (entry: Omit<LogEntry, "at">) => commit({}, entry);

  const busy = async <T,>(key: string, label: string, fn: () => Promise<T>): Promise<T> => {
    if (get().busy[key]) throw new Error(`Still working: ${get().busy[key]}`);
    set({ busy: { ...get().busy, [key]: label } });
    try {
      return await fn();
    } finally {
      const { [key]: _, ...rest } = get().busy;
      set({ busy: rest });
    }
  };

  const requireHeight = (): number => {
    const height = get().chain.height;
    if (height === null) throw new Error("Waiting for the testnet block height. Check your connection and try again.");
    return height;
  };

  const findIdentity = (name: string): L.Identity => {
    const id = identities.get(name);
    if (!id) throw new Error(`No identity named ${name}`);
    return id;
  };
  const findAccount = (name: string): C.ChainAccount => {
    const a = accounts.get(name);
    if (!a) throw new Error(`No account for ${name}`);
    return a;
  };

  /** Local view of an epoch: the public key is re-derived from the owner's seed held here. */
  const epochOf: L.EpochLookup = (senderId, epochId) => {
    const owner = get().identities.find((i) => identities.get(i.name) && L.eq(identities.get(i.name)!.id, senderId));
    if (!owner) return undefined;
    const e = get().epochs.find((x) => x.owner === owner.name && x.epochId === epochId);
    if (!e) return undefined;
    const key = L.newEpoch(findIdentity(owner.name), e.epochId, e.expiresAt, b(e.seed));
    return { epochId: e.epochId, expiresAt: e.expiresAt, publicKey: key.publicKey, binding: b(e.binding), seed: e.published ? b(e.seed) : undefined };
  };

  const liveEpoch = (owner: string): StoredEpoch | undefined => {
    const height = get().chain.height ?? 0;
    return get()
      .epochs.filter((e) => e.owner === owner && e.expiresAt >= height && !e.published)
      .sort((x, y) => y.epochId - x.epochId)[0];
  };

  const viewOf = async (name: string): Promise<AccountView> => {
    const a = findAccount(name);
    const [s, x] = await Promise.all([C.accountState(a, identities.get(name)?.seal.mlkemPublicKey), C.readX25519(a.evm)]);
    const mine = identities.get(name)?.seal.x25519PublicKey;
    const v = { ...s, mailbox: Boolean(x && mine && L.eq(x, mine)), checkedAt: Date.now() };
    set({ accountViews: { ...get().accountViews, [name]: v } });
    return v;
  };

  return {
    identities: [],
    epochs: [],
    messages: [],
    reports: [],
    log: [],
    hydrated: false,
    chain: { height: null, time: null, chainId: null, blockSeconds: null, pqc: null, error: null },
    accountViews: {},
    busy: {},
    chainReports: null,
    inboxes: {},

    account: (name) => accounts.get(name),
    identity: (name) => identities.get(name),
    nameOf: (address) => get().identities.find((i) => i.evm.toLowerCase() === address.toLowerCase())?.name ?? null,

    hydrate: async () => {
      if (get().hydrated) return;
      const p = load();
      await Promise.all(p.identities.map(derive));
      set({ ...p, hydrated: true });
      void get().refreshAccounts();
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

    refreshAccounts: async () => {
      await Promise.all(get().identities.map((i) => viewOf(i.name).catch(() => undefined)));
    },

    refreshReports: async () => {
      try {
        set({ chainReports: await C.listReports() });
      } catch {
        // keep the last list; the next refresh retries
      }
    },

    addIdentity: async (raw) => {
      const name = raw.trim().toLowerCase();
      if (!/^[a-z][a-z0-9-]{1,23}$/.test(name)) throw new Error("Use 2-24 letters, digits or dashes, starting with a letter.");
      if (get().identities.some((i) => i.name === name)) throw new Error(`${name} already exists on this device.`);
      const key = `0x${h(L.random(32))}` as const;
      const stored: StoredIdentity = { name, key, recoveryCode: generatePqcRecoveryCode(), sealSeed: h(L.random(32)), evm: "", cosmos: "" };
      await derive(stored);
      const a = findAccount(name);
      stored.evm = a.evm;
      stored.cosmos = a.cosmos;
      commit(
        { identities: [...get().identities, stored] },
        { kind: "keys", ok: true, text: `${name}: account ${a.cosmos} made in this browser, with an ML-DSA-87 key and ML-KEM-1024 + X25519 sealing keys` },
      );
      void viewOf(name).catch(() => undefined);
    },

    exportBackup: () => {
      const { identities: ids, epochs, messages, reports, log } = get();
      return JSON.stringify({ app: "frank-console", version: 2, savedAt: new Date().toISOString(), identities: ids, epochs, messages, reports, log }, null, 2);
    },

    importBackup: async (json) => {
      const d = JSON.parse(json) as Partial<Persisted> & { app?: string };
      if (d.app !== "frank-console" || !Array.isArray(d.identities)) throw new Error("That is not a Frank console backup.");
      for (const i of d.identities) {
        if (!/^0x[0-9a-f]{64}$/i.test(i.key) || !i.recoveryCode || !i.sealSeed) throw new Error(`Backup entry ${i.name ?? "?"} is incomplete.`);
      }
      const known = new Set(get().identities.map((i) => i.name));
      const added = d.identities.filter((i) => !known.has(i.name));
      await Promise.all(added.map(derive));
      const merge = <T,>(a: T[], b: T[] | undefined, key: (x: T) => string) => {
        const seen = new Set(a.map(key));
        return [...a, ...(b ?? []).filter((x) => !seen.has(key(x)))];
      };
      commit(
        {
          identities: [...get().identities, ...added],
          epochs: merge(get().epochs, d.epochs, (e) => `${e.owner}/${e.epochId}`),
          messages: merge(get().messages, d.messages, (m) => m.id),
          reports: merge(get().reports, d.reports, (r) => r.id),
        },
        { kind: "keys", ok: true, text: `restored ${added.length} account(s) from a backup` },
      );
      void get().refreshAccounts();
      return added.length;
    },

    removeAll: () => {
      accounts.clear();
      identities.clear();
      set({ accountViews: {} });
      commit({ identities: [], epochs: [], messages: [], reports: [], log: [] });
    },

    /** Gets an account ready to send Frank transactions: QOR for fees, its key in the PQC registry, an EVM window. */
    prepare: (name) =>
      busy(name, "getting the account ready", async () => {
        const a = findAccount(name);
        let v = await viewOf(name);
        if (v.uqor < 1_000_000n) {
          set({ busy: { ...get().busy, [name]: "asking the drip for QOR" } });
          const res = await fetch("/api/drip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: a.cosmos }) });
          const body = (await res.json()) as { hash?: string; error?: string };
          if (!res.ok || !body.hash) throw new Error(`Drip refused: ${body.error ?? res.status}`);
          note({ kind: "fund", ok: true, text: `${name}: received 3 QOR for fees`, tx: body.hash });
          for (let i = 0; i < 10 && (await viewOf(name)).uqor < 1_000_000n; i++) await pause(1500);
          v = await viewOf(name);
        }
        if (v.pqc === "another key") throw new Error(`${name}'s account already has a different PQC key on chain.`);
        if (v.pqc === "none") {
          set({ busy: { ...get().busy, [name]: "registering the ML-DSA-87 key" } });
          const r = await C.registerPqcKey(a);
          note({ kind: "pqc", ok: true, text: `${name}: ML-DSA-87 key registered in the chain's PQC registry with proof of possession (block ${r.height.toLocaleString()})`, tx: r.hash });
          await pause(2500);
          v = await viewOf(name);
        }
        if (v.kem !== "this key") {
          set({ busy: { ...get().busy, [name]: "publishing the ML-KEM-1024 key" } });
          const r = await C.registerKemKey(a, findIdentity(name).seal.mlkemPublicKey);
          note({ kind: "kem", ok: true, text: `${name}: ML-KEM-1024 key published in the chain's KEM registry, so others can seal to ${name}`, tx: r.hash });
          await pause(2500);
          v = await viewOf(name);
        }
        if (!v.window.live || v.window.remainingTxs < 2n || v.window.remainingBlocks < 100n) {
          set({ busy: { ...get().busy, [name]: "opening an EVM window" } });
          const r = await C.openWindow(a, 3000n, 12n);
          note({ kind: "window", ok: true, text: `${name}: EVM window opened with a hybrid secp256k1 + ML-DSA-87 transaction (12 transactions, 3,000 blocks)`, tx: r.hash });
          await pause(2500);
          v = await viewOf(name);
        }
        if (!v.mailbox) {
          set({ busy: { ...get().busy, [name]: "publishing the X25519 key" } });
          const r = await C.publishX25519(a, findIdentity(name).seal.x25519PublicKey);
          note({ kind: "kem", ok: true, text: `${name}: X25519 key published on FrankMailbox, the second half of the hybrid seal`, tx: r.hash });
          await viewOf(name);
        }
      }),

    quickStart: async () => {
      if (get().chain.height === null) await get().refreshChain();
      requireHeight();
      for (const name of ["alice", "bob", "moderator"]) if (!get().identities.some((i) => i.name === name)) await get().addIdentity(name);
      await get().prepare("alice");
      await get().prepare("bob");
      await get().prepare("moderator");
      if (!liveEpoch("alice")) await get().registerEpoch("alice", 600);
    },

    registerEpoch: (owner, blocks) =>
      busy(owner, "registering an epoch key", async () => {
        if (!Number.isInteger(blocks) || blocks < 10) throw new Error("An epoch must last at least 10 blocks.");
        const id = findIdentity(owner);
        const a = findAccount(owner);
        const height = await C.evmHeight();
        const epochId = Math.max(0, ...get().epochs.filter((e) => e.owner === owner).map((e) => e.epochId), Number(await C.publicClient.readContract({ address: C.EPOCHS_ADDRESS, abi: C.EPOCHS_ABI, functionName: "epochCount", args: [a.evm] })) - 1) + 1;
        const epoch = L.newEpoch(id, epochId, height + blocks);
        let r: C.EvmResult;
        try {
          r = await C.registerEpoch(a, epoch);
        } catch (e) {
          if (e instanceof C.ChainRefusal) throw new Error(`FrankEpochs refused: ${explainRefusal(e)}`);
          throw e;
        }
        const stored: StoredEpoch = { owner, epochId, expiresAt: epoch.expiresAt, seed: h(epoch.seed), binding: h(epoch.binding), published: false, registeredAt: r.block, tx: r.hash };
        commit(
          { epochs: [...get().epochs, stored] },
          { kind: "epoch", ok: true, text: `${owner}: epoch ${epochId} registered on FrankEpochs, bound by the registered long-term key; reports accepted until block ${stored.expiresAt.toLocaleString()}`, tx: r.hash },
        );
        void viewOf(owner).catch(() => undefined);
        return stored;
      }),

    publishSeed: (owner, epochId) =>
      busy(owner, "publishing a seed", async () => {
        const e = get().epochs.find((x) => x.owner === owner && x.epochId === epochId);
        if (!e) throw new Error("No such epoch.");
        let r: C.EvmResult;
        try {
          r = await C.publishSeed(findAccount(owner), epochId, b(e.seed));
        } catch (err) {
          if (err instanceof C.ChainRefusal) throw new Error(`FrankEpochs refused: ${explainRefusal(err)}`);
          throw err;
        }
        commit(
          { epochs: get().epochs.map((x) => (x === e ? { ...x, published: true, seedTx: r.hash } : x)) },
          { kind: "seed", ok: true, text: `${owner}: seed of epoch ${epochId} published on chain at block ${r.block.toLocaleString()}; anyone can now sign in that epoch`, tx: r.hash },
        );
      }),

    dueSeeds: () => {
      const h = get().chain.height;
      if (h === null) return [];
      return get().epochs.filter((e) => !e.published && h > e.expiresAt && get().identities.some((i) => i.name === e.owner));
    },

    publishDueSeeds: async () => {
      for (const e of get().dueSeeds()) {
        const k = `${e.owner}/${e.epochId}`;
        if (seedTried.has(k) || get().busy[e.owner]) continue;
        seedTried.add(k);
        try {
          await get().publishSeed(e.owner, e.epochId);
        } catch (err) {
          note({ kind: "seed", ok: false, text: `${e.owner}: could not publish the seed of epoch ${e.epochId} automatically (${(err as Error).message}). Publish it from the Keys page.` });
        }
      }
    },

    send: async ({ from, to, text, dishonestText }) => {
      if (!text.trim()) throw new Error("Write a message first.");
      if (from === to) throw new Error("Pick two different people.");
      const sender = findIdentity(from);
      const recipient = findIdentity(to);
      const kem = await C.kemState(findAccount(to).cosmos, recipient.seal.mlkemPublicKey);
      if (kem !== "this key") throw new Error(kem === "none" ? `${to} has no ML-KEM-1024 key in the chain's KEM registry. Press “Get ready” for ${to} on the Keys page.` : `The key on chain for ${to} is not the one this browser would seal to.`);
      const live = liveEpoch(from);
      if (!live) throw new Error(`${from} has no open epoch. Register one on the Keys page first.`);
      const epoch = L.newEpoch(sender, live.epochId, live.expiresAt, b(live.seed));
      const thread = get().messages.filter((m) => m.from === from && m.to === to);
      const last = thread[thread.length - 1];
      const prevHash = last ? L.postHash(fromStoredPost(last.post)) : L.GENESIS;
      const post = L.frank({ sender, epoch: { ...epoch, binding: b(live.binding) }, recipient, text, prevHash, ...(dishonestText ? { sealedText: dishonestText } : {}) });
      const toAcc = findAccount(to);
      const x = await C.readX25519(toAcc.evm);
      if (!x) throw new Error(`${to} has not published an X25519 key on FrankMailbox. Press “Get ready” for ${to} on the Keys page.`);
      const sealed = L.sealDelivery(post, { mlkemPublicKey: recipient.seal.mlkemPublicKey, x25519PublicKey: x });
      const r = await busy(from, "posting to FrankMailbox", () => C.postSealed(findAccount(from), toAcc.evm, sealed));
      const msg: StoredMessage = { id: uid(), from, to, post: toStoredPost(post), sentAt: r.block, dishonest: Boolean(dishonestText), tx: r.hash };
      commit(
        { messages: [...get().messages, msg] },
        { kind: "send", ok: true, text: `${from} → ${to}: ${sealed.length.toLocaleString()} sealed bytes posted on FrankMailbox at block ${r.block.toLocaleString()}; the franked message inside is signed in epoch ${live.epochId}`, tx: r.hash },
      );
      void get().loadInbox(to);
      return msg;
    },

    loadInbox: async (name) => {
      const me = findIdentity(name);
      const deliveries = await C.inboxOf(findAccount(name).evm);
      const out: Received[] = deliveries.map((d) => {
        const from = get().nameOf(d.from) ?? `${d.from.slice(0, 8)}…${d.from.slice(-4)}`;
        let post: L.Post;
        try {
          post = L.openDelivery(d.sealed, me);
        } catch (e) {
          return { tx: d.tx, block: d.block, from, nonce: d.nonce, post: null, result: { ok: false, reason: `the delivery does not open with ${name}'s keys` } };
        }
        if (!L.eq(post.senderId, L.idOf(d.from))) return { tx: d.tx, block: d.block, from, nonce: d.nonce, post, result: { ok: false, reason: "the post inside names a different sender than the account that delivered it" } };
        const senderName = get().nameOf(d.from);
        if (!senderName) return { tx: d.tx, block: d.block, from, nonce: d.nonce, post, result: { ok: false, reason: "sender is not an account in this browser, so its epoch keys are not known here" } };
        try {
          const opened = L.open(post, me, epochOf, findIdentity(senderName).signPub);
          return { tx: d.tx, block: d.block, from, nonce: d.nonce, post, result: { ok: true as const, text: opened.text, kf: opened.kf } };
        } catch (e) {
          return { tx: d.tx, block: d.block, from, nonce: d.nonce, post, result: { ok: false, reason: e instanceof Error ? e.message : String(e) } };
        }
      });
      set({ inboxes: { ...get().inboxes, [name]: out } });
      return out;
    },

    reportable: (name) =>
      (get().inboxes[name] ?? [])
        .filter((r) => r.post)
        .map((r) => ({ id: r.tx, from: get().nameOf(L.addressOf(r.post!.senderId)) ?? r.from, to: name, post: toStoredPost(r.post!), sentAt: r.block, dishonest: !r.result.ok, tx: r.tx })),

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

    report: ({ reporter, messageIds, mode, moderator, tamper, forgedText }) =>
      busy(reporter, "filing a report", async () => {
        const pool = [...get().reportable(reporter), ...get().messages];
        const chosen = messageIds.map((id) => pool.find((m) => m.id === id)).filter((m): m is StoredMessage => Boolean(m));
        if (tamper !== "forged" && chosen.length === 0) throw new Error("Pick at least one message.");
        const sender = tamper === "forged" ? (chosen[0]?.from ?? get().epochs.find((e) => e.published)?.owner ?? "alice") : chosen[0]!.from;
        if (mode === "sealed" && !moderator) throw new Error("Pick a moderator for a sealed report.");
        if (mode === "sealed" && moderator) {
          const kem = await C.kemState(findAccount(moderator).cosmos, findIdentity(moderator).seal.mlkemPublicKey);
          if (kem !== "this key") throw new Error(`${moderator} has no matching ML-KEM-1024 key in the chain's KEM registry. Press “Get ready” for ${moderator} on the Keys page.`);
        }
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
            items[0] = { ...items[0]!, post: { ...items[0]!.post, recipientId: findIdentity(other.name).id } };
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
        const epochIds = [...new Set(items.map((i) => i.post.epochId))];
        if (epochIds.length !== 1) throw new Error("These messages span more than one epoch. File one report per epoch.");
        const epochId = epochIds[0]!;
        const senderAddr = findIdentity(sender).address;
        const epochPub = await C.readEpochPub(senderAddr, epochId);
        if (!epochPub) throw new Error(`${sender} never registered epoch ${epochId} on chain.`);
        const call = C.reportCall({
          sender: senderAddr,
          epochId,
          epochPub,
          items,
          ...(mode === "sealed" && moderator ? { moderator: findIdentity(moderator).address, sealed: L.sealReport(items, findIdentity(moderator)) } : {}),
        });

        const a = findAccount(reporter);
        const height = await C.evmHeight();
        let rec: StoredReport = { id: uid(), reporter, sender, mode, moderator: mode === "sealed" ? moderator : null, tamper, messageIds, block: height, ok: false, reason: "", chainError: null, tx: null, gasUsed: null, at: Date.now() };
        try {
          await C.simulateEvm(a, call);
        } catch (e) {
          if (!(e instanceof C.ChainRefusal)) throw e;
          rec = { ...rec, reason: explainRefusal(e), chainError: e.message };
          commit({ reports: [rec, ...get().reports] }, { kind: "report", ok: false, text: `${reporter} reported ${sender} (${mode}, ${tamper}): FrankReports refused with ${e.message}` });
          return rec;
        }
        const v = await viewOf(reporter);
        if (!v.window.live || v.window.remainingTxs < 1n) throw new Error(`The chain accepts this report. ${reporter} needs an open EVM window to file it: press “Get ready” on the Keys page.`);
        const r = await C.fileReport(a, call);
        const n = items.length;
        rec = { ...rec, ok: true, block: r.block, tx: r.hash, gasUsed: r.gasUsed, reason: `${n} message${n === 1 ? "" : "s"} from ${sender} recorded by FrankReports at block ${r.block.toLocaleString()}` };
        commit({ reports: [rec, ...get().reports] }, { kind: "report", ok: true, text: `${reporter} reported ${sender} (${mode}): ${rec.reason}`, tx: r.hash });
        void get().refreshReports();
        void viewOf(reporter).catch(() => undefined);
        return rec;
      }),

    moderate: async (r, moderator) => {
      try {
        if (r.kind !== "sealed" || !r.sealedBlob) throw new Error("This report is not sealed.");
        const me = findIdentity(moderator);
        if (r.moderator !== me.address) throw new Error(`This report is sealed to ${get().nameOf(r.moderator ?? "") ?? r.moderator}, not ${moderator}.`);
        const back = await C.postsOfReport(r.tx);
        const openings = L.openReport(b(r.sealedBlob.slice(2)), me);
        if (openings.length !== back.posts.length) throw new Error("The sealed openings do not match the posts on chain.");
        const items = back.posts.map((p, i) => ({
          post: { envelope: new Uint8Array(0), envHash: p.envHash, C: p.C, sig: p.sig, prevHash: p.prevHash, epochId: back.epochId, senderId: L.idOf(back.sender), recipientId: p.recipientId },
          ...openings[i]!,
        }));
        // The chain already checked the binding, signatures, order and window when it accepted the report;
        // the moderator adds the commitment check over the sealed text.
        items.forEach((it, i) => {
          if (!L.eq(L.commit(it.kf, new TextEncoder().encode(it.text)), it.post.C)) throw new Error(`message ${i + 1}: text does not match the sender's commitment`);
        });
        note({ kind: "moderate", ok: true, text: `${moderator} opened sealed report #${r.id} and checked ${items.length} commitment(s) against the posts on chain` });
        return { ok: true, reason: "Every commitment matches the text, and the chain already checked signatures, order and window.", texts: items.map((i) => i.text) };
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        note({ kind: "moderate", ok: false, text: `${moderator} could not verify sealed report #${r.id}: ${reason}` });
        return { ok: false, reason, texts: [] };
      }
    },
  };
});

export const TAMPERS: { value: Tamper; label: string; hint: string }[] = [
  { value: "none", label: "Honest report", hint: "Submit exactly what you received." },
  { value: "edit", label: "Edit a word", hint: "Change the last word of the first message. A public report shows the refusal on chain; a sealed one is caught by the moderator." },
  { value: "drop", label: "Drop the middle message", hint: "Needs three consecutive messages." },
  { value: "reorder", label: "Swap the first two", hint: "Needs two consecutive messages." },
  { value: "reroute", label: "Claim it was sent to someone else", hint: "Swap the recipient on the first message." },
  { value: "move-signature", label: "Move the signature to another envelope", hint: "Keep the signature, swap the envelope." },
  { value: "forged", label: "Forge with the published seed", hint: "Only after the sender has published an epoch seed." },
];
