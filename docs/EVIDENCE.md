# Reopen · evidence

Every figure in the README and the other docs, with where it came from. This is the one file that names existing work, on purpose: a claim that nobody does this needs the neighbours on the record.

## Chain parameters (QoreChain testnet, `qorechain-diana`)

Read at height **10,921,289** (2026-11-28 17:08:59 UTC) from `https://api-testnet.qore.host/qorechain/crossvm/v1/params`:

| Parameter | Value |
|---|---|
| `enabled` | `true` |
| `max_message_size` | `65536` |
| `max_block_wasm_gas` | `3000000` |
| `max_tx_wasm_share_bps` | `5000` |
| `wasm_congestion_factor_micro` | `1000000` |
| `bridge_allowed_targets` | four `cosmwasm:` contracts (code IDs 1, 5, 6, 865) and `svm:11111111111111111111111111111111` |

Re-read it:

```
curl -s https://api-testnet.qore.host/qorechain/crossvm/v1/params
```

## Bridge behaviour (QoreChain docs)

Source: QoreChain cross-VM reference, https://docs.qorechain.io/developer-guide/cross-vm-interoperability

- "A Solidity contract calls the bridge precompile at `0x0000000000000000000000000000000000000901`. The call runs inside the EVM transaction … and a revert anywhere undoes both sides."
- A synchronous call returns the target's answer; plain `CALL` only, selector `0x3c11078c`.
- Calls through the `0x0901` bridge are admitted only inside an open EVM authorisation window.
- A target not in `bridge_allowed_targets`, or whose code changed since it was pinned, reverts with `cross-VM bridge call refused`.

Also confirmed from the `qorechain-core` source by a reviewer: CosmWasm contracts get no gRPC or Stargate queries, so a Native contract cannot read the key registry. Reopen passes the buyer's keys in the payload and binds them by hash.

## Our own measurements

| Claim | How to re-run | Result |
|---|---|---|
| The dispute check decides 7 of 7 cases as designed | `experiments/01-dispute-check/dispute.mjs` | see `experiments/README.md` |
| Rust ML-KEM-1024 equals the browser library byte for byte | `experiments/02-rust-mlkem` | 1,568-byte ciphertext and shared secret identical |
| The Rust code compiles for the Native lane | `cargo build --release --target wasm32-unknown-unknown` | 92,571 bytes |
| Gas of one judge call | not yet run | gate 1 in the README |

## Prior work Reopen builds on

| Work | What it does | Where Reopen differs |
|---|---|---|
| Zero-knowledge contingent payment, "pay-to-sudoku" (2016); attack: Campanelli, Gennaro, Goldfeder, Nizzardo, *Zero-Knowledge Contingent Payments Revisited*, CCS 2017, https://eprint.iacr.org/2017/566 | Buyer pays against a ZK proof about hidden data | The attack came through the proof's setup parameters. Reopen uses no ZK proof and has no setup |
| Dziembowski, Eckey, Faust, *FairSwap: How to fairly exchange digital goods*, CCS 2018 | Contract judges a short proof of misbehaviour; the decryption key is published on chain | Reopen keeps the proof-of-misbehaviour idea; the key is sealed to the buyer and only revealed in a dispute |
| Eckey, Faust, Schlosser, *OptiSwap: Fast Optimistic Fair Exchange*, 2020, https://eprint.iacr.org/2019/1330 | Cheap honest path, interactive dispute | Same cheap honest path; Reopen's dispute is one call |
| FileBounty (2020) | Chunked SHA-256 across transactions for large files | Same running-hash idea for records above the payload limit |
| Tas et al., *Atomic and Fair Data Exchange via Blockchain*, CCS 2024, https://eprint.iacr.org/2024/418 | Verifiable encryption under a committed key (KZG); key released on chain | Its encryption rests on pairing assumptions a quantum computer breaks. Reopen is ML-KEM-1024 + X25519 and keeps the key private on the honest path |

## Field scan

On 28 Nov 2026 we read 234 public QoreChain project pages and searched them for on-chain ML-KEM work. None rebuilds an ML-KEM envelope on chain.

| Project | Closest practice | Gap |
|---|---|---|
| project-01 | Sealed bids opened by committee members, decrypted in their browsers; contract checks signatures | No envelope is rebuilt or decrypted by a contract |
| project-02 | Hybrid-signed invoices and documents with keys bound on chain | Decryption is client-side only |
| project-03 | Atomic EVM and Native settlement of sealed bids | Native side holds escrow and commitments; no cryptography runs there |
