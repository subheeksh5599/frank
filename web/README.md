# Frank web

The Frank site, the browser console and its one backend route, in one Next.js app.

- `/`: the landing page.
- `/dashboard`: the console. It covers keys, compose, inbox, report and moderation.
- `/api/drip`: funds new console accounts with test QOR.

## Accounts

Every person in the console is a real QoreChain testnet account, made in this browser.
- **Keys.** Each account has a secp256k1 key for its `0x` / `qor1` address. Its ML-DSA-87 and ML-KEM-1024 + X25519 keys are derived from secrets kept in `localStorage`. That storage is for testnet accounts only.
- **Get ready.** This button does five things, all as real transactions:
  1. Asks the drip for 3 QOR.
  2. Registers the ML-DSA-87 key in the chain's PQC registry, with proof of possession.
  3. Publishes the ML-KEM-1024 key in the chain's KEM registry.
  4. Publishes the X25519 key on `FrankMailbox`, the second half of the hybrid seal.
  5. Opens an EVM window with a hybrid secp256k1 + ML-DSA-87 transaction. The testnet admits EVM transactions only inside such a window.
- **Epochs and seeds.** Registering an epoch key and publishing its seed are transactions to `FrankEpochs`. While the console is open it publishes each seed by itself once the epoch closes; the Keys page lists any seed that is still overdue.
- **Sending.** The browser reads the recipient's ML-KEM-1024 key from the KEM registry and X25519 key from `FrankMailbox`, refuses to seal if they are not the keys it would seal to, and posts the sealed message with `FrankMailbox.post`.
- **Inbox.** It reads the `Posted` events addressed to the account, opens each delivery, and checks the commitment and the signature before showing anything. Reports use the messages exactly as delivered.
- **Reports.** Every report is first sent to the deployed `FrankReports` as an `eth_call`. A refusal shows the contract's own error. A report that passes is signed and mined. Sealed is the default; a public report needs an extra tick, because its text stays on chain.
- **Backup.** The Keys page exports every key, epoch and message as JSON and restores it into another browser. Clearing site data without a backup loses the accounts.
- **Moderation.** It reads `SealedReport` events and the posts in each report's transaction from the chain, opens the sealed blob, and checks every commitment.

The contract addresses are in `src/lib/frank/deployment.ts`, which `chain/deploy.mjs` writes.

## Run

```bash
npm install
npm run build && npm start   # http://localhost:4180
npm test                     # protocol tests (node --test)
```

The drip needs `web/.env.local`, which git ignores:

```
FRANK_TREASURY_KEY=0x...            # secp256k1 key of a funded testnet account
FRANK_TREASURY_RECOVERY_CODE=QRC1-...  # its ML-DSA-87 recovery code; the key must be registered on chain
```

The drip sends 3 QOR per request. It refuses accounts that already hold 1.5 QOR, allows one request per account every 30 minutes and 30 requests an hour in total, and sends one transaction at a time. `GET /api/drip` shows the treasury's balance, and the Overview page shows it as setups left. When the treasury is empty the drip says so and points to the faucet.

## Layout

| Path | What it is |
| --- | --- |
| `src/lib/frank/protocol.ts` | Frank, open, report, sealed report, epoch keys, seed forgery check |
| `src/lib/frank/deployment.ts` | The live contract addresses and endpoints |
| `src/lib/console/chain.ts` | Every chain call: accounts, PQC and KEM registries, EVM windows, contract calls, events |
| `src/lib/console/store.ts` | Console state and persistence |
| `src/app/api/drip/route.ts` | The drip |
| `src/app/dashboard/*` | Console pages |
| `src/components/console/ui/*` | Console UI primitives |
| `src/lib/content.ts` | Landing copy |
| `scripts/assets/*` | Scripts that re-letter and render the landing artwork, and draw the seal mark (`logo.py`, `intro.py`) |

## Credits

- Landing page structure and artwork come from the Lunar site ([Venkat5599/NR](https://github.com/Venkat5599/NR)). The scripts in `scripts/assets/` re-letter that artwork for Frank.
- Console primitives are adapted from [shadcn-dashboard-landing-template](https://github.com/shadcnstore/shadcn-dashboard-landing-template) (MIT; see `src/components/console/ui/LICENSE-shadcn-template`), which builds on [shadcn/ui](https://ui.shadcn.com) and [Base UI](https://base-ui.com).
- Account setup, the EVM window and hybrid signing follow QoreChain's public workshop code ([qorechain/build-before-qday](https://github.com/qorechain/build-before-qday), Apache-2.0).
- Libraries:
  - [`@qorechain/qoreseal`](https://www.npmjs.com/package/@qorechain/qoreseal) for envelopes.
  - [`@qorechain/sdk`](https://www.npmjs.com/package/@qorechain/sdk) and [`@qorechain/evm`](https://www.npmjs.com/package/@qorechain/evm) for accounts, hybrid signing, the PQC and KEM registries and EVM windows.
  - [`@cosmjs/stargate`](https://github.com/cosmos/cosmjs) for broadcasting.
  - [viem](https://viem.sh) for EVM calls.
  - [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum) for ML-DSA-87.
  - [`@noble/hashes`](https://github.com/paulmillr/noble-hashes) for hashing.
  - [Next.js](https://nextjs.org), [React](https://react.dev), [Tailwind CSS](https://tailwindcss.com), [zustand](https://github.com/pmndrs/zustand), [PixiJS](https://pixijs.com), [Motion](https://motion.dev), [Lucide](https://lucide.dev) icons.
  - [Foundry](https://getfoundry.sh) and [forge-std](https://github.com/foundry-rs/forge-std) for the contracts.
- Fonts:
  - EB Garamond (SIL OFL).
  - PP Neue Montreal, carried over from the original site.
