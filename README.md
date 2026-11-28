<div align="center">

# LUE

### Pay for a sealed record. If it isn't what its source signed, the chain opens it and refunds you.

*Lue* is Finnish for "read!" The chain reads the record so nobody has to take the seller's word for it.

![Status](https://img.shields.io/badge/status-design%20%2B%20day--one%20checks-f59e0b)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)
![Checks](https://img.shields.io/badge/day--one%20checks-4%20Rust%20tests%20%C2%B7%207%2F7%20dispute%20cases-2ecc71)
![Stack](https://img.shields.io/badge/Solidity%20%C2%B7%20Rust%2FCosmWasm%20%C2%B7%20ML--KEM--1024%20%C2%B7%20ML--DSA--87-14151a)

[![Protocol](https://img.shields.io/badge/read-the%20protocol-2563eb)](docs/PROTOCOL.md)
[![Pitch](https://img.shields.io/badge/read-the%20pitch-2563eb)](docs/PITCH.md)
[![Evidence](https://img.shields.io/badge/check-the%20evidence-2563eb)](docs/EVIDENCE.md)
[![Run it](https://img.shields.io/badge/run-the%20day--one%20checks-24292f)](#-run-the-day-one-checks)

</div>

**Status: the protocol is specified and its core cryptography runs off chain. No contract is deployed yet.** Every row below says what exists today.

Lue is a marketplace for records someone else vouches for: a garage's inspection report, a lab result, a registry extract. The record is sealed to the buyer with ML-KEM-1024 and X25519. If the buyer says it's wrong, the seller has to reveal how it sealed the record, and **QoreChain itself rebuilds the envelope, decrypts it, and checks the source's ML-DSA-87 signature in one transaction**. No arbiter, no support ticket, no key published to the world on the honest path.

```
SEALED TO YOU  ≠  READABLE BY ANYONE        a dispute opens one copy, never the others
SIGNED BY THE SOURCE  ≠  SIGNED BY THE SELLER    the seller cannot vouch for junk
EVM HOLDS THE MONEY  +  NATIVE RUNS THE CRYPTO   one transaction, both sides or neither
```

## Live status

Chain figures read at `qorechain-diana` height 10,921,289.

| Surface | Status | The evidence |
|---|---|---|
| Protocol specification | Done | [docs/PROTOCOL.md](docs/PROTOCOL.md) |
| Dispute check, off chain (hybrid ML-KEM-1024 + X25519, ML-DSA-87 source signature) | Done: 7 of 7 cases decided as designed | `experiments/01-dispute-check/dispute.mjs`, output below |
| ML-KEM-1024 in Rust for the Native lane | Done: compiles to a 92,087-byte wasm, equal to the browser library byte for byte | `experiments/02-rust-mlkem` |
| Bridge enabled on testnet, 64 KiB payloads | Done (read from chain) | [docs/EVIDENCE.md](docs/EVIDENCE.md#chain-parameters-qorechain-testnet-qorechain-diana) |
| Judge call under the 1,500,000 Native gas cap | **Not measured** | Gate 1 |
| Native contract (CosmWasm) | Not built | Build plan, day 1 |
| EVM market contract | Not built | Build plan, day 2 |
| Store-code and allowlist proposals | Not submitted | Gate 3 |
| Web app | Not built | Build plan, day 3 |

## The 20-second pitch

You buy a used car's inspection report from a dealer. Today you get a PDF and hope. With Lue, the garage signs the report, the dealer seals it to you and posts a bond, and you pay. If the report is edited, belongs to another car, or never arrives, you flag it. The dealer must reveal its sealing values; QoreChain's Native lane rebuilds the envelope and decrypts it, the EVM checks the garage's post-quantum signature, and the money moves in the same transaction. Try to frame an honest dealer and your own transaction reverts.

## Table of contents

- [Live status](#live-status)
- [The 20-second pitch](#the-20-second-pitch)
- [Run the day-one checks](#-run-the-day-one-checks)
- [What Lue is NOT](#what-lue-is-not)
- [The problem I set out to solve](#the-problem-i-set-out-to-solve)
- [What I'm building](#what-im-building)
- [Architecture](#architecture)
- [The dispute, step by step](#the-dispute-step-by-step)
- [Where the guarantee is enforced](#where-the-guarantee-is-enforced)
- [Attack → test](#attack--test)
- [Gates](#gates)
- [Build plan](#build-plan)
- [Limitations](#limitations)
- [Security](#security)
- [Tech stack](#tech-stack)
- [Documentation](#documentation)
- [License](#license)

## ▶ Run the day-one checks

```
$ cd experiments && npm install && npm run -s dispute
buyer decrypts off chain:           Inspection report VIN-TEST-0001: brakes pass, odometer 48,210 km.
1 honest seller, buyer disputes:   BUYER_LOST (record carries a valid source signature)
2 seller swaps in an edited record: SELLER_CHEATED (source signature invalid)
3 buyer submits a tampered chunk:  REVERT: encrypted record is not the one the seller signed
4 buyer claims a different text:   REVERT: buyer's claimed plaintext is not what the envelope opens to
5 seller reveals a wrong m:        SELLER_CHEATED (revealed m does not rebuild the sealed key)
6 dispute with someone else's key: REVERT: buyer keys do not match the hash recorded at purchase
7 seller sends a different car:    SELLER_CHEATED (source signature invalid)
```

```
$ npm run -s vector && cd 02-rust-mlkem && cargo test -q -- --nocapture
vec.json written: ek 1568 B, ct 1568 B
test result: ok. 3 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.02s
RUST == NOBLE: ct 1568 bytes and shared secret match
test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s
```

What each case means: [experiments/README.md](experiments/README.md).

## What Lue is NOT

- **Not a new idea in general.** Contracts that judge "you sent me the wrong file" have been studied since 2016. Lue's twist is narrow: the decryption key stays sealed to the buyer with ML-KEM-1024 + X25519 on the honest path, and the chain itself rebuilds that envelope during a dispute. The earlier work is credited in [docs/EVIDENCE.md](docs/EVIDENCE.md#prior-work-lue-builds-on).
- **Not a truth oracle.** It proves a record is what its source signed, for the record ID the offer named. It cannot prove the garage inspected the brakes honestly.
- **Not an escrow with a human in the loop.** Nobody can override a verdict, including us.
- **Not private after a dispute.** Revealing the sealing values makes that one buyer's copy public. Each buyer gets a fresh key, so other copies stay sealed.

## The problem I set out to solve

Records that matter are vouched for by one party and sold by another. The buyer cannot check the record before paying without the seller giving it away, and cannot get money back afterwards without someone deciding who is lying. Contracts that try to judge this publish the decryption key, which destroys privacy, or rely on pairing-based encryption that a quantum computer will break. On top of that, the EVM cannot afford ML-KEM-1024: there is no precompile, and running it in plain Solidity would cost millions of gas.

## What I'm building

| Piece | Language | Job |
|---|---|---|
| `LueMarket` | Solidity, EVM lane | Offers, payments, bonds, deadlines; `pqcKeyStatus` and `pqcVerify` on every offer, reveal and source signature |
| `lue-judge` | Rust, CosmWasm, Native lane | Rebuild ML-KEM-1024 and X25519, unwrap the key, decrypt with AES-256-GCM, compare with SHA-256 |
| Web app | TypeScript | Source signs, seller lists and seals, buyer pays, decrypts and disputes, all in the browser |

## Architecture

```mermaid
flowchart TB
  subgraph People
    direction LR
    S[Source<br/>signs records, ML-DSA-87]
    D[Seller<br/>lists, seals, bonds]
    B[Buyer<br/>pays, decrypts, disputes]
  end
  subgraph Browser
    direction LR
    W[Web app<br/>seal and open, ML-KEM-1024 + X25519]
  end
  subgraph EVM["QoreChain EVM lane"]
    direction LR
    M[LueMarket.sol<br/>money, bonds, deadlines]
    P[pqcVerify / pqcKeyStatus<br/>precompiles]
  end
  subgraph Native["QoreChain Native lane"]
    direction LR
    J[lue-judge<br/>rebuild envelope, decrypt, compare]
  end
  S --> W
  D --> W
  B --> W
  W --> M
  M --> P
  M -- "0x0901 bridge, synchronous" --> J
```

```mermaid
sequenceDiagram
  participant B as Buyer
  participant M as LueMarket (EVM)
  participant J as lue-judge (Native)
  participant P as pqcVerify
  B->>M: dispute(offerId)
  Note over M: seller reveals m and xEph, signed, before the deadline
  B->>M: judge(offerId, buyer keys, claimed plaintext)
  M->>J: rebuild envelope and decrypt
  alt buyer keys, chunks or claimed text don't match
    J-->>M: revert, whole transaction undone
  else seller's values don't rebuild the envelope
    J-->>M: SellerCheated
  else decrypts to the claimed text
    J-->>M: Decrypted
    M->>P: source signature over recordId and body
    P-->>M: valid or invalid
  end
  M-->>B: refund and seller's bond, or buyer's bond to the seller
```

Money and post-quantum signatures cross from the browser to the EVM lane. Only the dispute crosses to the Native lane, as one synchronous call where a revert on either side undoes both.

## The dispute, step by step

1. **Pay.** The buyer sends price plus a small bond, and the contract records `sha256(kemPub ‖ xPub)`.
2. **Deliver.** The seller posts the sealed key and the encrypted record. The contract checks both against the seller's signed fingerprints as they arrive.
3. **Flag.** The buyer disputes. That is all the buyer does at this step.
4. **Reveal.** The seller posts the two values it sealed with, signed with ML-DSA-87. No reveal before the deadline means the seller loses.
5. **Judge.** Anyone calls it. The Native contract checks the buyer's keys against the purchase hash, rebuilds both layers, unwraps and checks the document key, decrypts, and requires the result to equal the buyer's claimed plaintext.
6. **Verify the source.** The EVM runs `pqcVerify` on that plaintext against the source key, over the record ID the offer named.
7. **Settle.** Funds move in the same transaction.

Every rule, with the byte formats: [docs/PROTOCOL.md](docs/PROTOCOL.md).

## Where the guarantee is enforced

| Guarantee | Module | Covered by |
|---|---|---|
| The buyer cannot swap in someone else's keys | `lue-judge` | case 6 today; contract test planned |
| The buyer cannot submit chunks the seller never signed | `lue-judge` | case 3 today; contract test planned |
| The buyer cannot claim a plaintext the envelope does not open to | `lue-judge` | case 4 today; contract test planned |
| A seller who reveals wrong values loses | `lue-judge` | case 5 today; contract test planned |
| An edited record loses, even with a real signature attached | `LueMarket` + `pqcVerify` | case 2 today; contract test planned |
| A genuine record for a different ID loses | `LueMarket` + `pqcVerify` | case 7 today; contract test planned |
| A silent seller loses | `LueMarket` | planned |
| A stolen classical key cannot post an offer or reveal | `LueMarket` + `pqcKeyStatus` | planned |

## Attack → test

| The abuse | The answer |
|---|---|
| Seller delivers junk, then claims it was fine | Source signature fails, seller's bond is taken (case 2) |
| Seller delivers a real report for a different car | Signature covers the record ID, seller loses (case 7) |
| Seller seals with one value and reveals another | Re-encapsulation does not match, seller loses (case 5) |
| Seller never answers the dispute | Deadline refunds the buyer (planned) |
| Buyer edits a chunk to frame the seller | Chunk fingerprint mismatch, transaction reverts (case 3) |
| Buyer claims the envelope opened to something else | Decryption ≠ claim, transaction reverts (case 4) |
| Buyer disputes with another person's keys | Key hash mismatch, transaction reverts (case 6) |
| Attacker with the seller's stolen ECDSA key | Every offer and reveal needs ML-DSA-87 (planned) |
| Record recorded today, broken by a quantum computer later | Key derived from both ML-KEM-1024 and X25519 |

## Gates

| # | Gate | Status | If it fails |
|---|---|---|---|
| 1 | One judge call under 1,500,000 Native gas (`max_block_wasm_gas` 3,000,000 × 50%) | Not measured | Split the call; if ML-KEM alone does not fit, the design changes |
| 2 | A failing Native call reverts the EVM transaction | Documented by QoreChain; confirm with one testnet call | Two-step settle |
| 3 | Store-code and allowlist proposals pass. The allowlist update replaces the whole list, so it must carry every current entry | Not submitted | No cross-engine judge |

## Build plan

| Day | Ships | Accepted when |
|---|---|---|
| 1 | `lue-judge` in CosmWasm; gas measured; store-code proposal submitted | Judge call measured under the cap with a real 4 KB record |
| 2 | `LueMarket.sol` with Foundry tests for every row above; allowlist proposal | All rows in "Where the guarantee is enforced" have a passing test |
| 3 | Web app: sign, list, seal, pay, decrypt, dispute | The six demo beats run end to end on testnet |
| 4 | Testnet runs with transaction hashes for every case; video | Every case has a hash in this README |

## Limitations

- Lue checks that a record matches its source's signature. It does not check the source.
- A dispute makes one buyer's copy public.
- Records larger than about 24 KB need a chunked judge with a running hash.
- The Native lane has no access to the key registry, so buyer keys are bound by a hash recorded at purchase instead of read from the registry.

## Security

- No keys, seed phrases or `.env` files are committed; `.env.example` lists the variables with blank values.
- The key that seals the record derives from both ML-KEM-1024 and X25519, so breaking one layer alone opens nothing.
- Each buyer gets a fresh document key.
- Nothing here has been audited yet.

## Tech stack

Solidity (Foundry) on the QoreChain EVM lane · Rust (CosmWasm) on the QoreChain Native lane · `ml-kem` (RustCrypto) · `@noble/post-quantum`, `@noble/curves`, `@noble/ciphers`, `@noble/hashes` · ML-KEM-1024, X25519, ML-DSA-87, AES-256-GCM, HKDF-SHA256.

## Documentation

| File | What it holds |
|---|---|
| [docs/PROTOCOL.md](docs/PROTOCOL.md) | Byte formats, state machine, the judge call, chain limits |
| [docs/PITCH.md](docs/PITCH.md) | Problem, mechanism, demo beats, self-estimate, kill checks |
| [docs/EVIDENCE.md](docs/EVIDENCE.md) | Every figure with its source, prior work, field scan |
| [experiments/README.md](experiments/README.md) | Day-one checks and their output |

## License

[MIT](LICENSE).
