// Probes the live PQC precompiles with the deployer's registered key (read-only eth_calls).
import { createPublicClient, http, parseAbi, toHex } from "viem";
import { ml_dsa87 } from "@noble/post-quantum/ml-dsa.js";
import { deployer } from "./account.mjs";

const abi = parseAbi([
  "function pqcVerify(bytes pubkey, bytes signature, bytes message) view returns (bool)",
  "function pqcKeyStatus(address account) view returns (bool, uint8, bytes, bool)",
]);
const client = createPublicClient({ transport: http("https://evm-testnet.qore.host") });
const { acc } = await deployer();

const [registered, algo, pub, proven] = await client.readContract({ address: "0x0000000000000000000000000000000000000a02", abi, functionName: "pqcKeyStatus", args: [acc.evm] });
console.log("pqcKeyStatus", { registered, algo, pubBytes: (pub.length - 2) / 2, proven, matchesLocal: pub.toLowerCase() === toHex(acc.pqc.publicKey) });

const msg = new TextEncoder().encode("frank probe");
const sig = ml_dsa87.sign(msg, acc.pqc.secretKey);
const ok = await client.readContract({ address: "0x0000000000000000000000000000000000000a01", abi, functionName: "pqcVerify", args: [toHex(acc.pqc.publicKey), toHex(sig), toHex(msg)] });
const bad = await client.readContract({ address: "0x0000000000000000000000000000000000000a01", abi, functionName: "pqcVerify", args: [toHex(acc.pqc.publicKey), toHex(sig), toHex(new TextEncoder().encode("frank probf"))] });
console.log("pqcVerify valid:", ok, " tampered:", bad, " sig bytes:", sig.length);
