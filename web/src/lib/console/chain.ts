// Everything the console sends to or reads from the QoreChain testnet. Used by the
// browser console and by chain/e2e.mjs (the live end-to-end run), so both exercise
// the same code.
//
// On this testnet every account signs Native transactions with BOTH secp256k1 and
// ML-DSA-87 (hybrid mode is "required"), and an EVM transaction is admitted only
// inside an "EVM window" the account opened with such a hybrid transaction. So an
// identity here is a full QoreChain account: one secp256k1 key for the 0x / qor1
// address, plus the ML-DSA-87 key the chain's PQC registry holds for it.
import { StargateClient } from "@cosmjs/stargate";
import {
  EthNativeSigner,
  bank,
  buildRegisterPqcKeyMsg,
  fetchKemKey,
  msg as qoreMsg,
  fetchPqcStatus,
  isRegisteredPqcKey,
  openEvmWindowMsg,
  signProofOfPossession,
  unifiedAccountFromSeed,
  type UnifiedAccount,
} from "@qorechain/sdk";
import { evmWindowCost, evmWindowStatus } from "@qorechain/evm";
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  decodeFunctionData,
  defineChain,
  http,
  keccak256,
  parseAbi,
  toHex,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { DEPLOYMENT } from "../frank/deployment.ts";
import * as L from "../frank/protocol.ts";

export const NATIVE_CHAIN_ID = DEPLOYMENT.network;

export const qorechainTestnet = defineChain({
  id: DEPLOYMENT.evmChainId,
  name: "QoreChain testnet",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [DEPLOYMENT.evmRpc] } },
});

export const publicClient = createPublicClient({ chain: qorechainTestnet, transport: http(DEPLOYMENT.evmRpc) });

export const EPOCHS_ABI = parseAbi([
  "function register(uint32 epochId, uint64 expiresAt, bytes epochPub, bytes binding)",
  "function publishSeed(uint32 epochId, bytes32 seed)",
  "function epochOf(address owner, uint32 epochId) view returns ((bytes32 pubHash, uint64 expiresAt, uint64 registeredAt, bool published, bytes32 seed))",
  "function epochCount(address) view returns (uint32)",
  "event EpochRegistered(address indexed owner, uint32 indexed epochId, uint64 expiresAt, bytes epochPub)",
  "event SeedPublished(address indexed owner, uint32 indexed epochId, bytes32 seed)",
  "error NoPqcKey()",
  "error PossessionNotProven()",
  "error NotMlDsa87()",
  "error BadKeyLength()",
  "error EpochExists()",
  "error ExpiryNotInFuture()",
  "error BindingInvalid()",
  "error UnknownEpoch()",
  "error EpochStillOpen(uint64 expiresAt)",
  "error AlreadyPublished()",
]);

const POST = "(bytes32 commitment, bytes32 envHash, bytes32 recipient, bytes32 prevHash, bytes sig)";
export const REPORTS_ABI = parseAbi([
  `function reportPublic(address sender, uint32 epochId, bytes epochPub, ${POST}[] posts, (bytes32 kf, bytes text)[] openings) returns (uint256)`,
  `function reportSealed(address sender, uint32 epochId, bytes epochPub, ${POST}[] posts, address moderator, bytes sealedBlob) returns (uint256)`,
  "function reportCount() view returns (uint256)",
  "function reportAt(uint256 id) view returns ((address sender, address reporter, address moderator, uint32 epochId, uint16 count, uint64 block_, bytes32 firstHash, bytes32 lastHash, bytes32 sealedHash))",
  "event PublicReport(uint256 indexed id, address indexed sender, address indexed reporter, uint32 epochId, bytes[] texts)",
  "event SealedReport(uint256 indexed id, address indexed sender, address indexed moderator, address reporter, uint32 epochId, bytes sealedBlob)",
  "error EmptyReport()",
  "error CountMismatch()",
  "error UnknownEpoch()",
  "error WrongEpochKey()",
  "error ReportedAfterExpiry(uint64 expiresAt)",
  "error NotTheRecipient(uint256 index)",
  "error CommitmentMismatch(uint256 index)",
  "error SignatureInvalid(uint256 index)",
  "error OutOfOrder(uint256 index)",
  "error NoModerator()",
]);

export const MAILBOX_ABI = parseAbi([
  "function publishKey(bytes32 x25519)",
  "function post(address to, bytes sealedPost)",
  "function x25519Of(address) view returns (bytes32)",
  "event Posted(address indexed to, address indexed from, uint256 indexed nonce, bytes sealedPost)",
  "error EmptyKey()",
  "error EmptyPost()",
  "error PostTooLarge(uint256 size)",
  "error NoRecipient()",
]);

const EPOCHS = DEPLOYMENT.FrankEpochs.address as Hex;
const MAILBOX = DEPLOYMENT.FrankMailbox.address as Hex;
const REPORTS = DEPLOYMENT.FrankReports.address as Hex;
export const EPOCHS_ADDRESS = EPOCHS;
export const REPORTS_ADDRESS = REPORTS;
export const DEPLOYMENT_INFO = DEPLOYMENT;
export const keccakHex = (b: L.Bytes): Hex => keccak256(b);

// --- accounts -------------------------------------------------------------------

export type ChainAccount = { acc: UnifiedAccount; key: Hex; evm: Hex; cosmos: string };

export async function deriveAccount(key: Hex, recoveryCode: string): Promise<ChainAccount> {
  const acc = await unifiedAccountFromSeed(L.fromHex(key.slice(2)), { recoveryCode });
  return { acc, key, evm: acc.evm.toLowerCase() as Hex, cosmos: acc.cosmos };
}

export type AccountState = {
  uqor: bigint;
  pqc: "none" | "this key" | "another key";
  /** The account's ML-KEM-1024 key in the chain's KEM registry, compared with the one in this browser. */
  kem: "none" | "this key" | "another key";
  window: { live: boolean; remainingTxs: bigint; remainingBlocks: bigint; expiryHeight: bigint };
};

export async function kemState(cosmos: string, local: L.Bytes): Promise<AccountState["kem"]> {
  const k = await fetchKemKey({ rest: DEPLOYMENT.rest, address: cosmos });
  if (!k.found || !k.key) return "none";
  return L.eq(k.key.publicKey, local) ? "this key" : "another key";
}

export async function accountState(a: ChainAccount, mlkemPub?: L.Bytes): Promise<AccountState> {
  const [bal, pqc, w, kem] = await Promise.all([
    fetch(`${DEPLOYMENT.rest}/cosmos/bank/v1beta1/balances/${a.cosmos}/by_denom?denom=uqor`, { cache: "no-store" }).then((r) => r.json()),
    fetchPqcStatus({ rest: DEPLOYMENT.rest, address: a.cosmos }),
    evmWindowStatus({ rest: DEPLOYMENT.rest, address: a.cosmos }),
    mlkemPub ? kemState(a.cosmos, mlkemPub) : Promise.resolve("none" as const),
  ]);
  const uqor = BigInt((bal as { balance?: { amount?: string } }).balance?.amount ?? "0");
  return {
    uqor,
    pqc: !pqc.registered ? "none" : isRegisteredPqcKey(pqc, a.acc.pqc.publicKey) ? "this key" : "another key",
    kem,
    window: { live: w.found && w.live, remainingTxs: w.remainingTxs, remainingBlocks: w.remainingBlocks, expiryHeight: w.expiryHeight },
  };
}

async function sequence(cosmos: string): Promise<{ accountNumber: bigint; sequence: bigint }> {
  const res = await fetch(`${DEPLOYMENT.rest}/cosmos/auth/v1beta1/accounts/${cosmos}`, { cache: "no-store" });
  if (res.status === 404) throw new Error("This account has no QOR yet, so the chain does not know it. Fund it first.");
  if (!res.ok) throw new Error(`account query failed (HTTP ${res.status})`);
  const body = (await res.json()) as { account?: { base_account?: Record<string, string> } & Record<string, unknown> };
  const a = (body.account?.base_account ?? body.account ?? {}) as Record<string, string>;
  return { accountNumber: BigInt(a.account_number ?? "0"), sequence: BigInt(a.sequence ?? "0") };
}

export type NativeResult = { hash: string; height: number };

/** Signs and broadcasts a Native transaction; hybrid unless it is the one PQC registration. */
export async function broadcastNative(a: ChainAccount, mode: "hybrid" | "classical", messages: Parameters<EthNativeSigner["sign"]>[0]["messages"]): Promise<NativeResult> {
  const { accountNumber, sequence: seq } = await sequence(a.cosmos);
  const signer = new EthNativeSigner(a.acc, { signMode: mode, rest: DEPLOYMENT.rest });
  const transport = await StargateClient.connect(DEPLOYMENT.rpc);
  try {
    const res = await signer.signAndBroadcast(transport, {
      chainId: NATIVE_CHAIN_ID,
      accountNumber,
      sequence: seq,
      fee: { amount: [{ denom: "uqor", amount: "100000" }], gas: "800000" },
      messages,
    });
    return { hash: res.transactionHash, height: Number(res.height) };
  } finally {
    transport.disconnect();
  }
}

/** Puts the account's ML-DSA-87 key in the chain's PQC registry, with proof of possession. */
export function registerPqcKey(a: ChainAccount): Promise<NativeResult> {
  const proofOfPossession = signProofOfPossession({ chainId: NATIVE_CHAIN_ID, account: a.cosmos, keypair: a.acc.pqc });
  return broadcastNative(a, "classical", [buildRegisterPqcKeyMsg(a.cosmos, { pqcKeypair: a.acc.pqc, proofOfPossession })]);
}

/** Publishes the account's ML-KEM-1024 key in the chain's KEM registry, so others seal to it. */
export function registerKemKey(a: ChainAccount, mlkemPublicKey: L.Bytes): Promise<NativeResult> {
  return broadcastNative(a, "hybrid", [qoreMsg.pqc.registerKemKey({ sender: a.cosmos, algorithmId: 2, publicKey: mlkemPublicKey })]);
}

/** Opens an EVM window sized for `txs` transactions of up to 3M gas each. */
export function openWindow(a: ChainAccount, blocks = 3000n, txs = 12n): Promise<NativeResult> {
  const maxValue = evmWindowCost({ gas: 3_000_000n, maxFeePerGas: 250_000_000_000n }) * txs;
  return broadcastNative(a, "hybrid", [openEvmWindowMsg({ sender: a.cosmos, blocks, maxTxs: txs, maxValue })]);
}

export function sendQor(a: ChainAccount, toCosmos: string, uqor: bigint): Promise<NativeResult> {
  return broadcastNative(a, "hybrid", [bank.send({ fromAddress: a.cosmos, toAddress: toCosmos, amount: [{ denom: "uqor", amount: uqor.toString() }] })]);
}

// --- EVM transactions --------------------------------------------------------------

export type EvmResult = { hash: Hex; block: number; gasUsed: number };

/** A refusal decoded from the live contract, e.g. `SignatureInvalid(0)`. */
export class ChainRefusal extends Error {
  constructor(
    readonly errorName: string,
    readonly args: readonly unknown[],
  ) {
    super(`${errorName}(${args.map(String).join(", ")})`);
  }
}

function asRefusal(error: unknown): never {
  if (error instanceof BaseError) {
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError && revert.data?.errorName) throw new ChainRefusal(revert.data.errorName, revert.data.args ?? []);
    throw new Error(error.shortMessage);
  }
  throw error;
}

type Call = { address: Hex; abi: typeof EPOCHS_ABI | typeof REPORTS_ABI | typeof MAILBOX_ABI; functionName: string; args: readonly unknown[] };

/** Runs the call against the live contract first (eth_call), then mines it. */
async function sendEvm(a: ChainAccount, call: Call): Promise<EvmResult> {
  const account = privateKeyToAccount(a.key);
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await publicClient.simulateContract({ ...(call as any), account });
  } catch (e) {
    asRefusal(e);
  }
  const wallet = createWalletClient({ chain: qorechainTestnet, transport: http(DEPLOYMENT.evmRpc), account });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const gas = await publicClient.estimateContractGas({ ...(call as any), account });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hash = await wallet.writeContract({ ...(call as any), gas: (gas * 13n) / 10n });
  const r = await publicClient.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`transaction ${hash} reverted on chain`);
  return { hash, block: Number(r.blockNumber), gasUsed: Number(r.gasUsed) };
}

/** Only the eth_call against the live contract: the chain's verdict without mining. */
export async function simulateEvm(a: ChainAccount, call: Call): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await publicClient.simulateContract({ ...(call as any), account: privateKeyToAccount(a.key) });
  } catch (e) {
    asRefusal(e);
  }
}

export const evmHeight = async (): Promise<number> => Number(await publicClient.getBlockNumber());

export function registerEpochCall(e: L.Epoch): Call {
  return { address: EPOCHS, abi: EPOCHS_ABI, functionName: "register", args: [e.epochId, BigInt(e.expiresAt), toHex(e.publicKey), toHex(e.binding)] };
}
export const registerEpoch = (a: ChainAccount, e: L.Epoch) => sendEvm(a, registerEpochCall(e));
export const publishSeed = (a: ChainAccount, epochId: number, seed: L.Bytes) =>
  sendEvm(a, { address: EPOCHS, abi: EPOCHS_ABI, functionName: "publishSeed", args: [epochId, toHex(seed)] });

export type ChainEpoch = { pubHash: Hex; expiresAt: number; registeredAt: number; published: boolean; seed: Hex };
export async function readEpoch(owner: string, epochId: number): Promise<ChainEpoch | null> {
  const e = await publicClient.readContract({ address: EPOCHS, abi: EPOCHS_ABI, functionName: "epochOf", args: [owner as Hex, epochId] });
  if (/^0x0+$/.test(e.pubHash)) return null;
  return { pubHash: e.pubHash, expiresAt: Number(e.expiresAt), registeredAt: Number(e.registeredAt), published: e.published, seed: e.seed };
}

/** The epoch public key exactly as the owner registered it, read from the EpochRegistered event. */
export async function readEpochPub(owner: string, epochId: number): Promise<L.Bytes | null> {
  const logs = await publicClient.getContractEvents({
    address: EPOCHS,
    abi: EPOCHS_ABI,
    eventName: "EpochRegistered",
    args: { owner: owner as Hex, epochId },
    fromBlock: BigInt(DEPLOYMENT.FrankEpochs.block),
  });
  const last = logs[logs.length - 1];
  return last?.args.epochPub ? L.fromHex(last.args.epochPub.slice(2)) : null;
}

const postArg = (p: L.Post) => ({
  commitment: toHex(p.C),
  envHash: toHex(L.envHashOf(p)),
  recipient: toHex(p.recipientId),
  prevHash: toHex(p.prevHash),
  sig: toHex(p.sig),
});

export function reportCall(args: { sender: string; epochId: number; epochPub: L.Bytes; items: L.ReportItem[]; moderator?: string; sealed?: L.Bytes }): Call {
  const { sender, epochId, epochPub, items, moderator, sealed } = args;
  const posts = items.map((i) => postArg(i.post));
  if (moderator && sealed) {
    return { address: REPORTS, abi: REPORTS_ABI, functionName: "reportSealed", args: [sender as Hex, epochId, toHex(epochPub), posts, moderator as Hex, toHex(sealed)] };
  }
  const openings = items.map((i) => ({ kf: toHex(i.kf), text: toHex(new TextEncoder().encode(i.text)) }));
  return { address: REPORTS, abi: REPORTS_ABI, functionName: "reportPublic", args: [sender as Hex, epochId, toHex(epochPub), posts, openings] };
}
export const fileReport = (a: ChainAccount, call: Call) => sendEvm(a, call);

export type ChainReport = {
  id: number;
  kind: "public" | "sealed";
  sender: string;
  reporter: string;
  moderator: string | null;
  epochId: number;
  block: number;
  tx: Hex;
  texts: string[];
  sealedBlob: Hex | null;
};

/** Every report the contract recorded, read from its events. */
export async function listReports(): Promise<ChainReport[]> {
  const fromBlock = BigInt(DEPLOYMENT.FrankReports.block);
  const [pub, sealed] = await Promise.all([
    publicClient.getContractEvents({ address: REPORTS, abi: REPORTS_ABI, eventName: "PublicReport", fromBlock }),
    publicClient.getContractEvents({ address: REPORTS, abi: REPORTS_ABI, eventName: "SealedReport", fromBlock }),
  ]);
  const dec = new TextDecoder();
  const out: ChainReport[] = [
    ...pub.map((l) => ({
      id: Number(l.args.id),
      kind: "public" as const,
      sender: String(l.args.sender).toLowerCase(),
      reporter: String(l.args.reporter).toLowerCase(),
      moderator: null,
      epochId: Number(l.args.epochId),
      block: Number(l.blockNumber),
      tx: l.transactionHash,
      texts: (l.args.texts ?? []).map((t) => dec.decode(L.fromHex(String(t).slice(2)))),
      sealedBlob: null,
    })),
    ...sealed.map((l) => ({
      id: Number(l.args.id),
      kind: "sealed" as const,
      sender: String(l.args.sender).toLowerCase(),
      reporter: String(l.args.reporter).toLowerCase(),
      moderator: String(l.args.moderator).toLowerCase(),
      epochId: Number(l.args.epochId),
      block: Number(l.blockNumber),
      tx: l.transactionHash,
      texts: [],
      sealedBlob: (l.args.sealedBlob ?? null) as Hex | null,
    })),
  ];
  return out.sort((x, y) => y.id - x.id);
}

/** The posts a report carried, decoded from its transaction on chain. */
export async function postsOfReport(tx: Hex): Promise<{ sender: string; epochId: number; epochPub: L.Bytes; posts: { C: L.Bytes; envHash: L.Bytes; recipientId: L.Bytes; prevHash: L.Bytes; sig: L.Bytes }[] }> {
  const t = await publicClient.getTransaction({ hash: tx });
  const { args } = decodeFunctionData({ abi: REPORTS_ABI, data: t.input });
  const [sender, epochId, epochPub, posts] = args as unknown as [Hex, number, Hex, { commitment: Hex; envHash: Hex; recipient: Hex; prevHash: Hex; sig: Hex }[]];
  const b = (x: Hex) => L.fromHex(x.slice(2));
  return {
    sender: sender.toLowerCase(),
    epochId: Number(epochId),
    epochPub: b(epochPub),
    posts: posts.map((p) => ({ C: b(p.commitment), envHash: b(p.envHash), recipientId: b(p.recipient), prevHash: b(p.prevHash), sig: b(p.sig) })),
  };
}

export const explorerTx = (hash: string) => (DEPLOYMENT.explorer ? `${DEPLOYMENT.explorer}/tx/${hash}` : null);

// --- delivery through FrankMailbox ----------------------------------------------------

export async function readX25519(account: string): Promise<L.Bytes | null> {
  const k = await publicClient.readContract({ address: MAILBOX, abi: MAILBOX_ABI, functionName: "x25519Of", args: [account as Hex] });
  return /^0x0+$/.test(k) ? null : L.fromHex(k.slice(2));
}

export const publishX25519 = (a: ChainAccount, key: L.Bytes) =>
  sendEvm(a, { address: MAILBOX, abi: MAILBOX_ABI, functionName: "publishKey", args: [toHex(key)] });

export const postSealed = (a: ChainAccount, to: string, sealed: L.Bytes) =>
  sendEvm(a, { address: MAILBOX, abi: MAILBOX_ABI, functionName: "post", args: [to as Hex, toHex(sealed)] });

export type Delivery = { from: string; to: string; nonce: number; block: number; tx: Hex; sealed: L.Bytes };

/** Every sealed post addressed to `to`, oldest first, read from FrankMailbox events. */
export async function inboxOf(to: string): Promise<Delivery[]> {
  const logs = await publicClient.getContractEvents({
    address: MAILBOX,
    abi: MAILBOX_ABI,
    eventName: "Posted",
    args: { to: to as Hex },
    fromBlock: BigInt(DEPLOYMENT.FrankMailbox.block),
  });
  return logs.map((l) => ({
    from: String(l.args.from).toLowerCase(),
    to: String(l.args.to).toLowerCase(),
    nonce: Number(l.args.nonce),
    block: Number(l.blockNumber),
    tx: l.transactionHash,
    sealed: L.fromHex(String(l.args.sealedPost).slice(2)),
  }));
}
