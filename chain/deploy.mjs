// Deploys LueEpochs and LueReports to the QoreChain testnet from the deployer account
// and writes chain/deployments.json. Needs a live EVM window (node account.mjs open).
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, defineChain, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { deployer } from "./account.mjs";

export const qorechainTestnet = defineChain({
  id: 9800,
  name: "QoreChain testnet",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: ["https://evm-testnet.qore.host"] } },
});

const art = (name) => JSON.parse(readFileSync(new URL(`../contracts/out/${name}.sol/${name}.json`, import.meta.url)));
const { privateKey } = await deployer();
const account = privateKeyToAccount(privateKey);
const pub = createPublicClient({ chain: qorechainTestnet, transport: http() });
const wallet = createWalletClient({ chain: qorechainTestnet, transport: http(), account });

async function deploy(name, args = []) {
  const a = art(name);
  const hash = await wallet.deployContract({ abi: a.abi, bytecode: a.bytecode.object, args });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${name} deploy reverted: ${hash}`);
  const code = await pub.getCode({ address: r.contractAddress });
  if (!code || code === "0x") throw new Error(`${name} has no code at ${r.contractAddress}`);
  console.log(`${name} ${r.contractAddress} tx ${hash} block ${r.blockNumber} gas ${r.gasUsed}`);
  return { address: r.contractAddress, tx: hash, block: Number(r.blockNumber), gasUsed: Number(r.gasUsed) };
}

const epochs = await deploy("LueEpochs");
const reports = await deploy("LueReports", [epochs.address]);
const linked = await pub.readContract({ address: reports.address, abi: art("LueReports").abi, functionName: "epochs" });
if (linked.toLowerCase() !== epochs.address.toLowerCase()) throw new Error("LueReports points at the wrong LueEpochs");
const out = { network: "qorechain-diana", evmChainId: 9800, deployer: account.address, LueEpochs: epochs, LueReports: reports, deployedAt: new Date().toISOString() };
writeFileSync(new URL("./deployments.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
const ts = `// Written from chain/deployments.json by chain/deploy.mjs. The live Lue contracts on the QoreChain testnet.
export const DEPLOYMENT = {
  network: "qorechain-diana",
  evmChainId: 9800,
  evmRpc: "https://evm-testnet.qore.host",
  rest: "https://api-testnet.qore.host",
  rpc: "https://rpc-testnet.qore.host",
  explorer: "https://dashboard.qorechain.io/explorer",
  LueEpochs: { address: "${epochs.address.toLowerCase()}", block: ${epochs.block} },
  LueReports: { address: "${reports.address.toLowerCase()}", block: ${reports.block} },
} as const;
`;
writeFileSync(new URL("../web/src/lib/lue/deployment.ts", import.meta.url), ts);
console.log("wrote chain/deployments.json and web/src/lib/lue/deployment.ts (update EPOCHS_CONTRACT in experiments/01-franking/lue.mjs too)");
