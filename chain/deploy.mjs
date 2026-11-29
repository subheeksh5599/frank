// Deploys the Frank contracts to the QoreChain testnet from the deployer account, merges
// the result into chain/deployments.json and regenerates web/src/lib/frank/deployment.ts.
// Needs a live EVM window (node account.mjs open).
//   node deploy.mjs                    # FrankEpochs, FrankReports, FrankMailbox
//   node deploy.mjs FrankMailbox       # only the named contracts
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, defineChain, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { deployer } from "./account.mjs";

export const qorechainTestnet = defineChain({
  id: 9800,
  name: "QoreChain testnet",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: ["https://evm-testnet.qore.host"] } },
});

const OUT = new URL("./deployments.json", import.meta.url);
const NAMES = ["FrankEpochs", "FrankReports", "FrankMailbox"];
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

const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT)) : {};
const out = { network: "qorechain-diana", evmChainId: 9800, deployer: account.address };
for (const n of NAMES) if (prev[n]) out[n] = prev[n];
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : NAMES;
for (const name of wanted) {
  if (!NAMES.includes(name)) throw new Error(`unknown contract ${name}`);
  if (name === "FrankReports") {
    if (!out.FrankEpochs) throw new Error("Deploy FrankEpochs first");
    out.FrankReports = await deploy("FrankReports", [out.FrankEpochs.address]);
    const linked = await pub.readContract({ address: out.FrankReports.address, abi: art("FrankReports").abi, functionName: "epochs" });
    if (linked.toLowerCase() !== out.FrankEpochs.address.toLowerCase()) throw new Error("FrankReports points at the wrong FrankEpochs");
  } else {
    out[name] = await deploy(name);
  }
}
out.deployedAt = new Date().toISOString();
writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");

const ts = `// Written from chain/deployments.json by chain/deploy.mjs. The live Frank contracts on the QoreChain testnet.
export const DEPLOYMENT = {
  network: "qorechain-diana",
  evmChainId: 9800,
  evmRpc: "https://evm-testnet.qore.host",
  rest: "https://api-testnet.qore.host",
  rpc: "https://rpc-testnet.qore.host",
  explorer: "https://dashboard.qorechain.io/explorer",
${NAMES.filter((n) => out[n]).map((n) => `  ${n}: { address: "${out[n].address.toLowerCase()}", block: ${out[n].block} },`).join("\n")}
} as const;
`;
writeFileSync(new URL("../web/src/lib/frank/deployment.ts", import.meta.url), ts);
console.log("wrote chain/deployments.json and web/src/lib/frank/deployment.ts");
if (wanted.includes("FrankEpochs")) {
  const ref = new URL("../experiments/01-franking/frank.mjs", import.meta.url);
  const src = readFileSync(ref, "utf8").replace(/EPOCHS_CONTRACT = Buffer\.from\('[0-9a-f]{40}'/, `EPOCHS_CONTRACT = Buffer.from('${out.FrankEpochs.address.slice(2).toLowerCase()}'`);
  writeFileSync(ref, src);
  console.log("updated EPOCHS_CONTRACT in experiments/01-franking/frank.mjs");
}
