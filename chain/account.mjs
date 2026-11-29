// Deployer account tools. The key is read from a 0600 file outside the repo
// (FRANK_ACCOUNT_FILE, default ~/.config/frank/deployer.env) and never printed.
//   node account.mjs status | register | open [blocks] [txs]
import { readFileSync } from "node:fs";
import { StargateClient } from "@cosmjs/stargate";
import {
  EthNativeSigner,
  buildRegisterPqcKeyMsg,
  fetchPqcStatus,
  getNetwork,
  isRegisteredPqcKey,
  openEvmWindowMsg,
  signProofOfPossession,
  unifiedAccountFromSeed,
} from "@qorechain/sdk";
import { evmWindowCost, evmWindowStatus } from "@qorechain/evm";

const net = getNetwork("testnet");
const REST = net.endpoints.rest;

export function loadEnvFile(path) {
  const out = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

export async function deployer() {
  const file = process.env.FRANK_ACCOUNT_FILE ?? `${process.env.HOME}/.config/frank/deployer.env`;
  const env = loadEnvFile(file);
  const acc = await unifiedAccountFromSeed(Uint8Array.from(Buffer.from(env.PRIVATE_KEY.slice(2), "hex")), {
    recoveryCode: env.QORE_PQC_RECOVERY_CODE,
  });
  return { acc, privateKey: env.PRIVATE_KEY };
}

async function sequence(address) {
  const res = await fetch(`${REST}/cosmos/auth/v1beta1/accounts/${address}`);
  if (!res.ok) throw new Error(`account query failed: HTTP ${res.status}`);
  const body = await res.json();
  const a = body.account?.base_account ?? body.account ?? {};
  return { accountNumber: BigInt(a.account_number ?? "0"), sequence: BigInt(a.sequence ?? "0") };
}

export async function broadcast(acc, mode, messages) {
  const { accountNumber, sequence: seq } = await sequence(acc.cosmos);
  const signer = new EthNativeSigner(acc, { signMode: mode, rest: REST });
  const transport = await StargateClient.connect(net.endpoints.rpc);
  try {
    const res = await signer.signAndBroadcast(transport, {
      chainId: net.chainId,
      accountNumber,
      sequence: seq,
      fee: { amount: [{ denom: "uqor", amount: "100000" }], gas: "800000" },
      messages,
    });
    return res;
  } finally {
    transport.disconnect();
  }
}

async function main() {
  const { acc } = await deployer();
  const cmd = process.argv[2] ?? "status";
  if (cmd === "status") {
    const pqc = await fetchPqcStatus({ rest: REST, address: acc.cosmos });
    const w = await evmWindowStatus({ rest: REST, address: acc.cosmos });
    console.log(JSON.stringify({ evm: acc.evm, cosmos: acc.cosmos, pqcRegistered: pqc.registered, mine: pqc.registered ? isRegisteredPqcKey(pqc, acc.pqc.publicKey) : null, window: w }, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
  } else if (cmd === "register") {
    const proofOfPossession = signProofOfPossession({ chainId: net.chainId, account: acc.cosmos, keypair: acc.pqc });
    const res = await broadcast(acc, "classical", [buildRegisterPqcKeyMsg(acc.cosmos, { pqcKeypair: acc.pqc, proofOfPossession })]);
    console.log("register", res.transactionHash, "code", res.code, "height", res.height);
  } else if (cmd === "open") {
    const blocks = BigInt(process.argv[3] ?? "3000");
    const maxTxs = BigInt(process.argv[4] ?? "20");
    const maxValue = evmWindowCost({ gas: 3_000_000n, maxFeePerGas: 250_000_000_000n }) * maxTxs;
    const res = await broadcast(acc, "hybrid", [openEvmWindowMsg({ sender: acc.cosmos, blocks, maxTxs, maxValue })]);
    console.log("open", res.transactionHash, "code", res.code, "height", res.height, `window ${blocks} blocks ${maxTxs} txs ${maxValue} uqor`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e?.message ?? e); process.exitCode = 1; });
