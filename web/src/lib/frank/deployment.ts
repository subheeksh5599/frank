// Written from chain/deployments.json by chain/deploy.mjs. The live Frank contracts on the QoreChain testnet.
export const DEPLOYMENT = {
  network: "qorechain-diana",
  evmChainId: 9800,
  evmRpc: "https://evm-testnet.qore.host",
  rest: "https://api-testnet.qore.host",
  rpc: "https://rpc-testnet.qore.host",
  explorer: "https://dashboard.qorechain.io/explorer",
  FrankEpochs: { address: "0xa40ba6d5ea2ff3b117f92456aab242941d6f02f4", block: 10966588 },
  FrankReports: { address: "0xcd4f511abacb9967d4fe6720fd1a3df8339d1f7e", block: 10966590 },
  FrankMailbox: { address: "0xc383754317bc6ccade6bbd17508a5f31689ba700", block: 10966592 },
} as const;
