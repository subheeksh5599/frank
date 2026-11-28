# Reopen · the technical pitch

## The problem

People pay for documents that someone else vouches for: a used car's inspection report from a garage, a lab result, a land-registry extract. The seller sends a PDF and the buyer trusts it. If it is fake, edited, or for a different car, the buyer's only recourse is an argument.

Putting the purchase on chain does not fix this by itself. A contract can hold the money, but it cannot look inside an encrypted file, so somebody still has to decide who is lying.

## Why it cannot be done today

- **The usual trick publishes the key.** Fair-exchange contracts that judge disputes have the seller post the decryption key on chain, where everyone can read it. Fine for public data, useless for a private report.
- **The newer trick is not post-quantum.** Encryption you can check before paying exists, but it rests on pairing maths that a quantum computer breaks, and it also releases the key on chain.
- **The EVM cannot afford ML-KEM.** There is no ML-KEM precompile, and running ML-KEM-1024 in plain Solidity would cost millions of gas.

## The mechanism

1. The **source** signs each record with ML-DSA-87, over the record ID and the body.
2. The **seller** lists it on the EVM with a bond. The buyer pays with a smaller bond and records a hash of their ML-KEM-1024 and X25519 public keys.
3. The seller seals a fresh key for this buyer only, with both an ML-KEM-1024 layer and an X25519 layer, and posts the encrypted record. The contract checks it against the seller's signed fingerprints as it is posted.
4. **Honest path:** the buyer decrypts off chain and confirms, or the window closes. Nothing else runs.
5. **Dispute:** the buyer flags. The seller must reveal the two secret values it used to seal. Silence is treated as cheating.
6. **Judge, in one transaction:** the EVM contract calls Reopen's Rust contract on the Native lane through the bridge. It rebuilds both layers, recovers the key, decrypts the record, and checks it equals the plaintext the buyer claims. Any mismatch caused by the buyer reverts. Back on the EVM, `pqcVerify` checks the source's signature on that plaintext.
7. Valid signature for the right record ID: the buyer loses the bond. Anything else: the buyer is refunded and the seller's bond is taken.

Full specification: [PROTOCOL.md](PROTOCOL.md).

## Why QoreChain is load-bearing

| QoreChain feature | What Reopen uses it for |
|---|---|
| `pqcVerify`, `pqcKeyStatus` | Every offer, reveal and source signature is ML-DSA-87, checked on chain |
| The Native (CosmWasm) lane | Runs ML-KEM-1024, X25519, AES-GCM and SHA-256 that the EVM cannot afford |
| The `0x0901` bridge | One atomic transaction: a revert on either side undoes both |
| Governance allowlist | Reopen's own Native contract, approved and pinned |
| Hybrid sealing (ML-KEM-1024 + X25519) | The same two layers QoreChain's own sealing kit uses |

Take away the Native lane and there is no judge. Take away the signature precompiles and there is no source to check against.

## Demo beats

1. **Honest sale.** A car report clears; the chain shows only ciphertext.
2. **Edited report.** A seller changes one digit of the odometer. Dispute: seller's bond taken, buyer refunded, in one transaction.
3. **Wrong car.** A genuine, signed report for another vehicle. Refused, because the signature covers the record ID.
4. **Framing attempt.** A buyer submits a tampered chunk, then a different claimed text. Both revert; the buyer's bond goes to the seller.
5. **Silent seller.** No reveal before the deadline; refund is automatic.
6. **Stolen classical key.** An attacker holding the seller's ordinary key cannot post an offer or a reveal.

The source in the demo is a test key we run, and we say so on screen.

## Who pays

Buyers pay the seller's price. The seller's bond is what makes the promise worth something. Disputes cost gas, paid by whoever calls the judge; the loser's bond covers it.

## Self-estimate against the published judging criteria

| Criterion | Weight | Estimate |
|---|---|---|
| Works as described | 25 | 19 |
| QoreChain tech usage | 25 | 24 |
| Post-quantum correctness | 20 | 19 |
| Originality | 15 | 12 |
| Clarity and UX | 15 | 10 |
| **Total** | **100** | **84** |

The tech-usage figure assumes the Native contract is approved in time. Without it there is no cross-engine judge, and the total falls to about 70.

## Limits

- Reopen proves a record **is what its source signed**. It cannot prove the source told the truth.
- A dispute makes that buyer's copy public. Fresh keys per buyer keep it to that one copy.
- The judge runs in one call only if it fits under the Native gas cap; larger records are judged in chunks.

## Day-one kill checks

| # | Check | Kills the idea if |
|---|---|---|
| 1 | One judge call (ML-KEM-1024 re-encapsulation, X25519, AES-GCM, SHA-256 over about 4 KB) under 1,500,000 Native gas | ML-KEM alone does not fit, even split across calls |
| 2 | A failing Native call reverts the EVM transaction | Documented as yes; confirm with one testnet call |
| 3 | Store-code and allowlist proposals pass | They do not pass before submission |
