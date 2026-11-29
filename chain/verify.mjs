// Checks that the bytecode on chain is the bytecode this repository builds (no explorer
// on chain 9800 verifies source). FrankReports holds one immutable, the FrankEpochs address,
// which is patched into the local build before comparing.  Run: node verify.mjs
import { readFileSync } from "node:fs";
import { createPublicClient, http } from "viem";

const dep = JSON.parse(readFileSync(new URL("./deployments.json", import.meta.url)));
const client = createPublicClient({ transport: http("https://evm-testnet.qore.host") });
const art = (n) => JSON.parse(readFileSync(new URL(`../contracts/out/${n}.sol/${n}.json`, import.meta.url)));

let ok = true;
for (const name of ["FrankEpochs", "FrankReports", "FrankMailbox"]) {
  const a = art(name);
  let local = a.deployedBytecode.object.toLowerCase();
  for (const refs of Object.values(a.deployedBytecode.immutableReferences ?? {})) {
    for (const { start, length } of refs) {
      const word = dep.FrankEpochs.address.slice(2).toLowerCase().padStart(length * 2, "0");
      local = local.slice(0, 2 + start * 2) + word + local.slice(2 + (start + length) * 2);
    }
  }
  const onChain = (await client.getCode({ address: dep[name].address })).toLowerCase();
  const same = onChain === local;
  ok &&= same;
  console.log(`${name.padEnd(11)} ${dep[name].address}  ${same ? "matches the source build" : "DIFFERS"}  (${(onChain.length - 2) / 2} bytes)`);
}
process.exitCode = ok ? 0 : 1;
