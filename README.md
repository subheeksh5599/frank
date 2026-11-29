<div align="center">

<img src="docs/featured.png" alt="Frank: prove what a sealed message said" width="820">

# FRANK

### Prove what a sealed message said. On chain, post-quantum, and only while it matters.

![Status](https://img.shields.io/badge/status-live%20on%20QoreChain%20testnet-2ecc71)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)
![Tests](https://img.shields.io/badge/tests-68%20passing-2ecc71)
[![CI](https://github.com/subheeksh5599/frank/actions/workflows/ci.yml/badge.svg)](https://github.com/subheeksh5599/frank/actions/workflows/ci.yml)
![Stack](https://img.shields.io/badge/QoreSeal%20hybrid%20%C2%B7%20ML--DSA--87%20%C2%B7%20Solidity-14151a)

[![Live](https://img.shields.io/badge/try%20it-frank--indol--one.vercel.app-000000)](https://frank-indol-one.vercel.app/dashboard)
[![Protocol](https://img.shields.io/badge/read-the%20protocol-2563eb)](docs/PROTOCOL.md)
[![Pitch](https://img.shields.io/badge/read-the%20pitch-2563eb)](docs/PITCH.md)
[![Evidence](https://img.shields.io/badge/check-the%20evidence-2563eb)](docs/EVIDENCE.md)
[![Security](https://img.shields.io/badge/read-the%20threat%20model-2563eb)](SECURITY.md)
[![Benchmarks](https://img.shields.io/badge/see-the%20benchmarks-2563eb)](docs/BENCHMARKS.md)
[![Run it](https://img.shields.io/badge/run-it-24292f)](#-run-it)

</div>

**Status: live on the QoreChain testnet.** All three contracts are deployed and match this repository's build. The console registers real accounts and files real reports, and every refusal shown is the deployed contract's own. Every row below says what exists today.

Frank lets the recipient of an end-to-end encrypted message prove to a contract exactly what it said and who sent it. Their key stays secret, their other messages stay sealed, the sender cannot deny it and the recipient cannot invent it. Messages are sealed with QoreSeal (ML-KEM-1024 + X25519). Every message is signed with a short-lived ML-DSA-87 key bound to the sender's registered key, and the contract checks reports with `pqcVerify`. When the window closes, the sender publishes the short-lived key's seed, so an old leaked message proves nothing anymore.

```
SEALED      ≠  UNPROVABLE       the recipient can prove one message without opening the rest
SIGNED      ≠  FOREVER          reports close with the epoch; after that anyone could have forged it
ONE ENVELOPE = ONE MESSAGE      a sender who commits to one text and seals another is refused
```

## Live status

Chain figures from the live run at `qorechain-diana` height 10,966,701 and the benchmark run at 10,967,802 (29 Nov 2026).

| Surface | Status | The evidence |
|---|---|---|
| `FrankEpochs` | Live at `0xa40ba6d5ea2ff3b117f92456aab242941d6f02f4` | [deploy tx](https://dashboard.qorechain.io/explorer/tx/0x95865649521baa45a686e0bcc62d1ba0018f0d5cbfc5aa02ed80876444f55011), bytecode matches the source (`npm run verify`) |
| `FrankReports` | Live at `0xcd4f511abacb9967d4fe6720fd1a3df8339d1f7e` | [deploy tx](https://dashboard.qorechain.io/explorer/tx/0xcd478eb5f5a1ed06e4998edd2850ab9f2dc81e68738fee65208dffe41d47a064), bytecode matches the source |
| `FrankMailbox` | Live at `0xc383754317bc6ccade6bbd17508a5f31689ba700`: delivers each message sealed to its recipient | [deploy tx](https://dashboard.qorechain.io/explorer/tx/0x1f89416a37efbcc0c8988ae2eb489624b626cfca9b0ea8f281cac7476670eeb9), bytecode matches the source |
| Contract tests | 42 of 42 pass, one fuzz test at 256 runs | `cd contracts && forge test` |
| Benchmarks | Sizes, browser timings, and gas for reports of 1 to 8 messages measured against the live contracts | [docs/BENCHMARKS.md](docs/BENCHMARKS.md), `chain/bench.json` |
| Threat model | Each guarantee mapped to its contract check and test; deniability limits stated | [SECURITY.md](SECURITY.md) |
| Live end-to-end run, real ML-DSA-87 signatures | 3 messages delivered on chain, 2 reports mined, 10 attacks refused by the contract | [docs/EVIDENCE.md](docs/EVIDENCE.md#live-run-on-the-testnet), `chain/evidence.json` |
| Live site | [frank-indol-one.vercel.app](https://frank-indol-one.vercel.app), console at [`/dashboard`](https://frank-indol-one.vercel.app/dashboard) | Vercel; the drip runs as a serverless route |
| Web console | Done: keys, compose, inbox, report, moderation, all against the live chain; seeds published automatically when an epoch closes; key backup and restore | `web/`, `npm run build && npm start` |
| Gas drip backend | Done: `/api/drip` funds new console accounts from a server-held key | `web/src/app/api/drip/route.ts` |
| Reference implementation and browser build | 14 and 12 tests pass | `experiments/`, `web/tests/` |
| Landing page | Done | `web/`, route `/` |
| Video | Not recorded yet | |

## The 20-second pitch

Alice sends Bob sealed messages. If one is a threat, Bob can file a report that the chain itself checks: the exact words, from Alice's registered key, in the order she sent them. Bob can't change a word, drop a message or pin it on someone else, and Alice can't deny it. A moderator can be the only one who reads it. Once the epoch closes, Alice publishes the epoch key's seed and anyone could have forged her old messages, so a leak from last month proves nothing. Accountable now, deniable later.

## Table of contents

- [Live status](#live-status)
- [The 20-second pitch](#the-20-second-pitch)
- [Run it](#-run-it)
- [What Frank is NOT](#what-frank-is-not)
- [The problem I set out to solve](#the-problem-i-set-out-to-solve)
- [What I'm building](#what-im-building)
- [Architecture](#architecture)
- [A report, step by step](#a-report-step-by-step)
- [Where the guarantee is enforced](#where-the-guarantee-is-enforced)
- [Attack → test](#attack--test)
- [What is left](#what-is-left)
- [Limitations](#limitations)
- [Security](#security)
- [Tech stack](#tech-stack)
- [Documentation](#documentation)
- [License](#license)

## ▶ Run it

```bash
# contracts: 42 tests (Foundry)
cd contracts && forge test

# the console and landing page, against the live testnet contracts
cd web && npm install && npm run build && npm start      # http://localhost:4180/dashboard
# the drip needs web/.env.local with FRANK_TREASURY_KEY and FRANK_TREASURY_RECOVERY_CODE (see .env.example)

# browser build of the protocol: 12 tests
cd web && npm test

# reference implementation: 14 tests
cd experiments && npm install && npm test

# live run against the deployed contracts (needs a funded account file, see .env.example)
cd chain && npm install && npm run e2e && npm run verify

# benchmarks: browser timings, and report gas by length against the live contracts
cd chain && npm run bench
```

In the console, **Set up Alice, Bob and a moderator** makes three testnet accounts in your browser. For each account the drip sends gas, the ML-DSA-87 key goes into the chain's PQC registry, the ML-KEM-1024 key into its KEM registry and the X25519 key onto `FrankMailbox`, and an EVM window opens. Alice also registers an epoch on `FrankEpochs`. That is 16 real transactions in about two minutes. Then:

- **Compose:** send messages. Each one is posted to `FrankMailbox`, sealed to the recipient.
- **Inbox:** read them back from the chain, opened and checked.
- **Report:** file a report, honest or tampered.
- **Moderation:** open a sealed report.

If the drip runs dry, the Overview page says so; claim test QOR at [dashboard.qorechain.io/faucet](https://dashboard.qorechain.io/faucet) for the account shown on Keys.

`chain/evidence.json` holds the output of the last live run:

```
refusal drill: edited word                    CommitmentMismatch(0)
refusal drill: middle message dropped         OutOfOrder(1)
refusal drill: first two swapped              OutOfOrder(1)
refusal drill: claimed as sent to carol       SignatureInvalid(0)
refusal drill: signature moved to another envelope   SignatureInvalid(0)
refusal drill: key alice never bound          WrongEpochKey()
refusal drill: filed by someone who is not the recipient   NotTheRecipient(0)
bob: public report mined                      754,381 gas
bob: sealed report mined                      793,910 gas
moderator: sealed report re-checked           3 of 3 verified
refusal drill: reported after the epoch closed     ReportedAfterExpiry(10966696)
alice: seed published                         53,608 gas
refusal drill: forgery with the published seed     ReportedAfterExpiry(10966696)
```

## What Frank is NOT

- **Not a new mechanism.** Message franking has existed since 2016, and the research behind it is credited in [docs/EVIDENCE.md](docs/EVIDENCE.md#prior-work). What Frank adds is the post-quantum construction, a contract as the verifier, and deniability enforced by the chain's block height.
- **Not a messenger.** Frank is the reporting layer for sealed messages. The web app is a minimal client to show it working.
- **Not metadata-private.** Messages travel through `FrankMailbox` sealed to their recipient, so the chain shows who wrote to whom and when, never what.
- **Not deniable during the window.** While an epoch is open, a message convinces anyone the recipient shows it to, not only a moderator. After expiry the contract refuses reports, and once the sender publishes the seed the old signature proves nothing. A public report stays on chain for good, which is why sealed is the default. Details: [SECURITY.md](SECURITY.md#deniability-plainly).

## The problem I set out to solve

Encryption that nobody else can read is also encryption nobody else can check. Recipients of abuse, fraud or broken promises in sealed messages have nothing but screenshots. Franking fixes this, but where it is deployed a company's server is the only verifier, and every deployed or published variant rests on cryptography a quantum computer breaks. Making franked messages permanently provable also creates the opposite harm: any leaked message becomes evidence forever. The earlier fix for that, designated-verifier signatures, is classical too.

## What I'm building

| Piece | Language | Job |
|---|---|---|
| `FrankEpochs` | Solidity | Registers epoch keys; checks the binding to the sender's long-term key with `pqcKeyStatus` and `pqcVerify`; stores the published seed after expiry |
| `FrankReports` | Solidity | Checks reported messages (commitment, signature, order, window) and records reports, public or sealed |
| `FrankMailbox` | Solidity | Delivers each message sealed to its recipient; holds X25519 keys for the hybrid seal |
| Console | TypeScript, Next.js | Accounts, send, open, report and moderate, with all sealing and signing in the browser |
| Drip | Next.js route | Funds new console accounts with test QOR from a key held only in the server's environment |
| `chain/` | Node | Deploy, account setup, the live end-to-end run and the bytecode check |

## Architecture

```mermaid
flowchart TB
  subgraph People
    direction LR
    A[Sender<br/>franks and seals]
    B[Recipient<br/>opens and reports]
    M[Moderator<br/>reads sealed reports]
  end
  subgraph Browser
    direction LR
    W[Web app<br/>QoreSeal hybrid seal and open, ML-DSA-87 signing]
  end
  subgraph Chain["QoreChain"]
    direction LR
    E[FrankEpochs.sol<br/>epoch keys, expiry, published seeds]
    R[FrankReports.sol<br/>commitment, signature, order, window]
    X[FrankMailbox.sol<br/>sealed deliveries, X25519 keys]
    P[pqcVerify / pqcKeyStatus<br/>precompiles]
    K[KEM key registry<br/>recipient and moderator keys]
  end
  A --> W
  B --> W
  M --> W
  W --> E
  W --> R
  W --> K
  W --> X
  E --> P
  R --> P
  R --> E
```

```mermaid
sequenceDiagram
  participant B as Recipient (browser)
  participant R as FrankReports
  participant E as FrankEpochs
  participant P as pqcVerify
  B->>B: open envelope, recompute commitment, check signature
  B->>R: report(posts, franking keys and texts, or a blob sealed to the moderator)
  R->>E: epoch key and expiry for each message
  alt block.number > expiry
    R-->>B: refused, reported after the epoch expired
  else
    R->>R: commitment and order checks
    R->>P: signature over commitment, envelope hash, recipient, previous hash
    P-->>R: valid or invalid
    R-->>B: report recorded, or refused with the reason
  end
```

Messages reach the chain only as ciphertext, each sealed to its recipient on `FrankMailbox`. Reports carry commitments, signatures and envelope hashes. Plaintext reaches the chain only in a public report the recipient chooses to make.

## A report, step by step

1. **Epoch.** The sender registers a short-lived ML-DSA-87 key, bound by a signature from their registered long-term key and an expiry height.
2. **Send.** Each message goes out as a QoreSeal hybrid envelope carrying a random franking key. Outside it sit a commitment and the epoch key's signature over the commitment, the envelope hash, the recipient and the previous message's hash. The whole post is sealed again to the recipient and delivered through `FrankMailbox`.
3. **Open.** The recipient's browser recomputes the commitment and refuses to show a message that does not match.
4. **Report.** The recipient submits one message or a consecutive run. A public report includes the texts; a sealed report seals them to the moderator.
5. **Check.** The contract checks the window, the commitment (public reports), the order and each signature, then records the report with its block.
6. **Close.** After expiry the sender's console publishes the epoch seed. Old messages become forgeable by anyone, and the contract accepts no more reports for that epoch.

Exact byte formats: [docs/PROTOCOL.md](docs/PROTOCOL.md).

## Where the guarantee is enforced

| Guarantee | Module | Covered by |
|---|---|---|
| The recipient cannot change a word | `FrankReports`, commitment check | `an edited word is refused` |
| The signature cannot be moved to another envelope | `FrankReports`, signature over the envelope hash | `the sender's signature moved onto a different envelope is refused` |
| A message cannot be passed off as sent to someone else | `FrankReports`, recipient under the signature | `a message franked to bob cannot be reported as if carol received it` |
| One envelope opens to one message | browser, commitment check before display | `a sender who commits to one text and seals another is rejected before anything is shown` |
| Only keys the sender bound can sign as the sender | `FrankEpochs`, binding checked with `pqcKeyStatus` + `pqcVerify` | `a key not bound by the sender cannot sign as the sender` |
| A report cannot drop or reorder messages | `FrankReports`, previous-hash chain | `dropping the middle message from a report is refused`, `reordering messages in a report is refused` |
| Old messages stop counting | `FrankReports` window, `FrankEpochs` seed | `a report filed after the epoch expired is refused`, `once the epoch key seed is published, anyone can forge a frank that verifies cryptographically` |
| Sealed reports are readable only by the moderator | QoreSeal to the moderator's key | `a sealed report opens only for the moderator, who can verify it` |

Every row has a Foundry test in `contracts/test/Frank.t.sol`, a reference test, and a live refusal in [docs/EVIDENCE.md](docs/EVIDENCE.md#refused-by-the-contract).

## Attack → test

| The abuse | The answer |
|---|---|
| Recipient edits the reported text | Commitment mismatch, refused |
| Recipient staples a real signature onto a fake envelope | Envelope hash is signed, refused |
| Recipient claims a message sent to Bob was sent to them | Recipient is signed, refused |
| Recipient cherry-picks one line out of a thread | Previous-hash chain, refused |
| Sender seals a different text from the one it committed to | Recipient's browser refuses to show it |
| Attacker with the sender's stolen ordinary key signs as the sender | Only epoch keys bound by the registered ML-DSA-87 key count |
| Someone digs up a leaked message from last year | Epoch expired, seed published, worthless as proof |
| Messages recorded today, broken by a quantum computer later | ML-KEM-1024 + X25519 for content, ML-DSA-87 for signatures |

## What is left

| Item | Status |
|---|---|
| Video, under three minutes | Not recorded |
| Source tracing for forwarded messages | Out of scope for v0 |
| Group chats, attachments, several devices per person | Out of scope for v0 |
| Recording a moderator's decision and enforcing it | Out of scope for v0; the contract records that a report passed its checks |
| Audit | Not done |

## Limitations

- Who wrote to whom, and who reported whom, is visible on chain. Content is sealed.
- A public report puts the reported text on chain for good, and anyone can check it while the epoch is open. Sealed reports, the console's default, avoid both.
- During an epoch, franked messages are not deniable. That is what makes reports work.
- Forwarded messages are not traced to their author in v0.
- Frank only works between people who both use it.
- The console keeps each account's keys in the browser's local storage. That is fine for testnet accounts and not for real ones.
- The chain cannot read a sealed report, so for sealed reports the commitment check is the moderator's, in the browser.

## Security

- No keys, seed phrases or `.env` files are committed; `.env.example` lists the variables with blank values.
- Sealing uses QoreSeal hybrid mode, so content stays sealed while either ML-KEM-1024 or X25519 holds.
- Long-term keys are accepted only with proof of possession, as QoreChain's `IQorePQC` interface requires.
- The epoch binding covers the chain id and the `FrankEpochs` address, so it cannot be replayed on another deployment.
- The drip's key exists only in the server's environment. It sends at most 3 QOR per account, refuses accounts that already hold 1.5 QOR, and is rate limited.
- Nothing here has been audited yet.

## Tech stack

`@qorechain/qoreseal` 0.1.0 (ML-KEM-1024 + X25519 + AES-256-GCM) · `@qorechain/sdk` and `@qorechain/evm` 0.14.0 (hybrid Native signing, PQC and KEM registries, EVM windows) · `@noble/post-quantum` (ML-DSA-87) · `@noble/hashes` (SHA-256) · viem · Solidity 0.8.28 (Foundry) on the QoreChain EVM with the `pqcVerify` and `pqcKeyStatus` precompiles · Next.js 16. Library credits: [web/README.md](web/README.md#credits).

## Documentation

| File | What it holds |
|---|---|
| [SECURITY.md](SECURITY.md) | Threat model: who can cheat, each guarantee mapped to the contract check and test, deniability limits, what is out of scope |
| [docs/BENCHMARKS.md](docs/BENCHMARKS.md) | Sizes, browser timings, and gas for every transaction and for reports of 1 to 8 messages |
| [docs/PROTOCOL.md](docs/PROTOCOL.md) | Byte formats, the checks, guarantees mapped to tests, costs |
| [docs/PITCH.md](docs/PITCH.md) | Problem, mechanism, demo beats, self-estimate, day-one checks |
| [docs/EVIDENCE.md](docs/EVIDENCE.md) | Prior work, QoreChain facts with sources, field scan |
| [experiments/README.md](experiments/README.md) | The reference tests and their output |
| [web/README.md](web/README.md) | The console, the drip and credits |
| [`chain/`](chain) | Deployment record, live run and benchmark records, scripts |

## License

[MIT](LICENSE).
