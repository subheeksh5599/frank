<div align="center">

# LUE

### Prove what a sealed message said. On chain, post-quantum, and only while it matters.

*Lue* is Finnish for "read!"

![Status](https://img.shields.io/badge/status-design%20%2B%20reference%20implementation-f59e0b)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)
![Tests](https://img.shields.io/badge/reference%20tests-14%20passing-2ecc71)
![Stack](https://img.shields.io/badge/QoreSeal%20hybrid%20%C2%B7%20ML--DSA--87%20%C2%B7%20Solidity-14151a)

[![Protocol](https://img.shields.io/badge/read-the%20protocol-2563eb)](docs/PROTOCOL.md)
[![Pitch](https://img.shields.io/badge/read-the%20pitch-2563eb)](docs/PITCH.md)
[![Evidence](https://img.shields.io/badge/check-the%20evidence-2563eb)](docs/EVIDENCE.md)
[![Run it](https://img.shields.io/badge/run-the%20tests-24292f)](#-run-the-reference-tests)

</div>

**Status: the protocol is specified and its reference implementation passes 14 tests against the real QoreSeal kit. No contract is deployed yet.** Every row below says what exists today.

Lue lets the recipient of an end-to-end encrypted message prove to a contract exactly what it said and who sent it. Their key stays secret, their other messages stay sealed, the sender cannot deny it and the recipient cannot invent it. Messages are sealed with QoreSeal (ML-KEM-1024 + X25519). Every message is signed with a short-lived ML-DSA-87 key bound to the sender's registered key, and the contract checks reports with `pqcVerify`. When the window closes, the sender publishes the short-lived key's seed, so an old leaked message proves nothing anymore.

```
SEALED      ≠  UNPROVABLE       the recipient can prove one message without opening the rest
SIGNED      ≠  FOREVER          reports close with the epoch; after that anyone could have forged it
ONE ENVELOPE = ONE MESSAGE      a sender who commits to one text and seals another is refused
```

## Live status

Chain figures read at `qorechain-diana` height 10,922,840.

| Surface | Status | The evidence |
|---|---|---|
| Protocol specification | Done | [docs/PROTOCOL.md](docs/PROTOCOL.md) |
| Reference implementation on the real QoreSeal 0.1.0 kit, hybrid mode | Done: 14 of 14 tests pass | `experiments/01-franking/lue.mjs`, output below |
| On-chain cost of one reported message | Estimated at about 84,000 gas from QoreChain's published `pqcVerify` pricing; not measured | [docs/PROTOCOL.md](docs/PROTOCOL.md#costs-from-the-chains-own-figures) |
| `LueEpochs` and `LueReports` contracts | Not built | Build plan, day 1 |
| Web app | Not built | Build plan, days 2-3 |
| Testnet deployment | Not done | Build plan, day 3 |

## The 20-second pitch

Alice sends Bob sealed messages. If one is a threat, Bob can file a report that the chain itself checks: the exact words, from Alice's registered key, in the order she sent them. Bob can't change a word, drop a message or pin it on someone else, and Alice can't deny it. A moderator can be the only one who reads it. Once the epoch closes, Alice publishes the epoch key's seed and anyone could have forged her old messages, so a leak from last month proves nothing. Accountable now, deniable later.

## Table of contents

- [Live status](#live-status)
- [The 20-second pitch](#the-20-second-pitch)
- [Run the reference tests](#-run-the-reference-tests)
- [What Lue is NOT](#what-lue-is-not)
- [The problem I set out to solve](#the-problem-i-set-out-to-solve)
- [What I'm building](#what-im-building)
- [Architecture](#architecture)
- [A report, step by step](#a-report-step-by-step)
- [Where the guarantee is enforced](#where-the-guarantee-is-enforced)
- [Attack → test](#attack--test)
- [Build plan](#build-plan)
- [Limitations](#limitations)
- [Security](#security)
- [Tech stack](#tech-stack)
- [Documentation](#documentation)
- [License](#license)

## ▶ Run the reference tests

```
$ cd experiments && npm install && npm test
✔ the recipient opens a franked message and sees the committed text (0.537667ms)
✔ a single message is verified on report (5.078084ms)
✔ a run of three consecutive messages is verified on report (14.283625ms)
✔ an edited word is refused (0.20375ms)
✔ the sender's signature moved onto a different envelope is refused (11.137417ms)
✔ a message franked to bob cannot be reported as if carol received it (4.683791ms)
✔ a sender who commits to one text and seals another is rejected before anything is shown (13.708125ms)
✔ a key not bound by the sender cannot sign as the sender (18.886042ms)
✔ dropping the middle message from a report is refused (9.512917ms)
✔ reordering messages in a report is refused (10.012625ms)
✔ a report filed after the epoch expired is refused (0.095542ms)
✔ once the epoch key seed is published, anyone can forge a frank that verifies cryptographically (17.027459ms)
✔ a sealed report opens only for the moderator, who can verify it (17.509916ms)
✔ signatures are ML-DSA-87 and envelopes are hybrid QoreSeal (2.452292ms)
ℹ tests 14
ℹ pass 14
ℹ fail 0
```

## What Lue is NOT

- **Not a new mechanism.** Message franking has existed since 2016, and the research behind it is credited in [docs/EVIDENCE.md](docs/EVIDENCE.md#prior-work). What Lue adds is the post-quantum construction, a contract as the verifier, and deniability enforced by the chain's block height.
- **Not a messenger.** Lue is the reporting layer for sealed messages. The web app is a minimal client to show it working.
- **Not metadata-private.** Who sends to whom is visible on chain. Only the content is sealed.
- **Not permanent proof.** Proof lasts as long as the epoch, by design.

## The problem I set out to solve

Encryption that nobody else can read is also encryption nobody else can check. Recipients of abuse, fraud or broken promises in sealed messages have nothing but screenshots. Franking fixes this, but where it is deployed a company's server is the only verifier, and every deployed or published variant rests on cryptography a quantum computer breaks. Making franked messages permanently provable also creates the opposite harm: any leaked message becomes evidence forever. The earlier fix for that, designated-verifier signatures, is classical too.

## What I'm building

| Piece | Language | Job |
|---|---|---|
| `LueEpochs` | Solidity | Registers epoch keys; checks the binding to the sender's long-term key with `pqcKeyStatus` and `pqcVerify`; stores the published seed after expiry |
| `LueReports` | Solidity | Checks reported messages (commitment, signature, order, window) and records reports, public or sealed |
| Web app | TypeScript | Send, open, report and moderate, with all sealing and opening in the browser through QoreSeal |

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
    E[LueEpochs.sol<br/>epoch keys, expiry, published seeds]
    R[LueReports.sol<br/>commitment, signature, order, window]
    P[pqcVerify / pqcKeyStatus<br/>precompiles]
    K[KEM key registry<br/>recipient and moderator keys]
  end
  A --> W
  B --> W
  M --> W
  W --> E
  W --> R
  W --> K
  E --> P
  R --> P
  R --> E
```

```mermaid
sequenceDiagram
  participant B as Recipient (browser)
  participant R as LueReports
  participant E as LueEpochs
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

Only commitments, signatures and envelope hashes cross from the browser to the chain. Plaintext crosses only in a public report the recipient chooses to make.

## A report, step by step

1. **Epoch.** The sender registers a short-lived ML-DSA-87 key, bound by a signature from their registered long-term key and an expiry height.
2. **Send.** Each message goes out as a QoreSeal hybrid envelope carrying a random franking key. Outside it sit a commitment and the epoch key's signature over the commitment, the envelope hash, the recipient and the previous message's hash.
3. **Open.** The recipient's browser recomputes the commitment and refuses to show a message that does not match.
4. **Report.** The recipient submits one message or a consecutive run. A public report includes the texts; a sealed report seals them to the moderator.
5. **Check.** The contract checks the window, the commitment (public reports), the order and each signature, then records the report with its block.
6. **Close.** After expiry the sender publishes the epoch seed. Old messages become forgeable by anyone, and the contract accepts no more reports for that epoch.

Exact byte formats: [docs/PROTOCOL.md](docs/PROTOCOL.md).

## Where the guarantee is enforced

| Guarantee | Module | Covered by |
|---|---|---|
| The recipient cannot change a word | `LueReports`, commitment check | `an edited word is refused` |
| The signature cannot be moved to another envelope | `LueReports`, signature over the envelope hash | `the sender's signature moved onto a different envelope is refused` |
| A message cannot be passed off as sent to someone else | `LueReports`, recipient under the signature | `a message franked to bob cannot be reported as if carol received it` |
| One envelope opens to one message | browser, commitment check before display | `a sender who commits to one text and seals another is rejected before anything is shown` |
| Only keys the sender bound can sign as the sender | `LueEpochs`, binding checked with `pqcKeyStatus` + `pqcVerify` | `a key not bound by the sender cannot sign as the sender` |
| A report cannot drop or reorder messages | `LueReports`, previous-hash chain | `dropping the middle message from a report is refused`, `reordering messages in a report is refused` |
| Old messages stop counting | `LueReports` window, `LueEpochs` seed | `a report filed after the epoch expired is refused`, `once the epoch key seed is published, anyone can forge a frank that verifies cryptographically` |
| Sealed reports are readable only by the moderator | QoreSeal to the moderator's key | `a sealed report opens only for the moderator, who can verify it` |

All rows are tested in the reference implementation. The Foundry tests for the contracts are next.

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

## Build plan

| Day | Ships | Accepted when |
|---|---|---|
| 1 | `LueEpochs.sol`, `LueReports.sol`, Foundry tests for every row above | Every guarantee has a passing contract test and gas is measured |
| 2 | Web app: send, open, report, moderate | The seven demo beats in [docs/PITCH.md](docs/PITCH.md) run locally |
| 3 | Testnet deployment, demo accounts registered with proof of possession | Every refusal has a transaction hash in this README |
| 4 | Video | Under three minutes, every beat on testnet |

## Limitations

- Who talks to whom is visible on chain.
- During an epoch, franked messages are not deniable. That is what makes reports work.
- Forwarded messages are not traced to their author in v0.
- Lue only works between people who both use it.

## Security

- No keys, seed phrases or `.env` files are committed; `.env.example` lists the variables with blank values.
- Sealing uses QoreSeal hybrid mode, so content stays sealed while either ML-KEM-1024 or X25519 holds.
- Long-term keys are accepted only with proof of possession, as QoreChain's `IQorePQC` interface requires.
- Nothing here has been audited yet.

## Tech stack

`@qorechain/qoreseal` 0.1.0 (ML-KEM-1024 + X25519 + AES-256-GCM) · `@noble/post-quantum` (ML-DSA-87) · `@noble/hashes` (SHA-256) · Solidity (Foundry) on the QoreChain EVM with the `pqcVerify` and `pqcKeyStatus` precompiles.

## Documentation

| File | What it holds |
|---|---|
| [docs/PROTOCOL.md](docs/PROTOCOL.md) | Byte formats, the checks, guarantees mapped to tests, costs |
| [docs/PITCH.md](docs/PITCH.md) | Problem, mechanism, demo beats, self-estimate, day-one checks |
| [docs/EVIDENCE.md](docs/EVIDENCE.md) | Prior work, QoreChain facts with sources, field scan |
| [experiments/README.md](experiments/README.md) | The reference tests and their output |

## License

[MIT](LICENSE).
