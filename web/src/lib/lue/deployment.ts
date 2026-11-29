// Written from chain/deployments.json by chain/deploy.mjs. The live Lue contracts on the QoreChain testnet.
export const DEPLOYMENT = {
  network: "qorechain-diana",
  evmChainId: 9800,
  evmRpc: "https://evm-testnet.qore.host",
  rest: "https://api-testnet.qore.host",
  rpc: "https://rpc-testnet.qore.host",
  explorer: "https://dashboard.qorechain.io/explorer",
  LueEpochs: { address: "0x7646879512c45d24bb4a9d3feea21204b6e1c38b", block: 10961059 },
  LueReports: { address: "0xead69e740e44fe54aa21474d00f61b1db0835e8a", block: 10961061 },
} as const;
