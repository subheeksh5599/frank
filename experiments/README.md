# Experiments

Day-one checks for Reopen, with their real output. Each one answers a question the design depends on. Nothing here touches the chain yet.

| # | Question | Result |
|---|---|---|
| 01 | Given only public data and the seller's two revealed values, can an outsider decide every dispute correctly, including a lying buyer? | **Yes.** 7 of 7 cases decided as designed |
| 02 | Does ML-KEM-1024 re-encapsulation compile for the Native lane (wasm32), and does it match the browser library byte for byte? | **Yes.** 92,571-byte wasm, ciphertext and shared secret identical |
| 03 | Does one dispute call fit under the Native gas cap? | **Not run yet.** See the gate in the main README |

## 01 · The dispute check, off chain

`01-dispute-check/dispute.mjs` is the reference for what the Native contract will do. The seller seals one ML-DSA-87-signed record to one buyer with an ML-KEM-1024 layer and an X25519 layer, choosing both secret values itself. The judge sees the buyer's public keys, the hash of those keys recorded at purchase, the seller's offer, the encrypted record, the two revealed values and the buyer's claimed plaintext.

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

Cases 3, 4 and 6 are a buyer trying to frame an honest seller. Each one reverts, so on chain the buyer's bond is lost when the window closes. Case 7 is a genuine, validly signed report for the wrong vehicle: the signature covers the record ID, so it fails against the ID the offer names.

## 02 · ML-KEM-1024 in Rust, for the Native lane

`02-rust-mlkem` uses the RustCrypto `ml-kem` crate with deterministic encapsulation: given the buyer's public key and the revealed 32-byte value, it rebuilds the exact ciphertext and shared secret. `gen-vector.mjs` writes a test vector from `@noble/post-quantum`, and `tests/interop.rs` checks Rust against it.

```
$ npm run -s vector
vec.json written: ek 1568 B, ct 1568 B
$ cd 02-rust-mlkem && cargo test -q -- --nocapture
test result: ok. 3 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.02s
RUST == NOBLE: ct 1568 bytes and shared secret match
test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.01s
$ cargo build --release --target wasm32-unknown-unknown -q
$ ls -l target/wasm32-unknown-unknown/release/reopen_mlkem.wasm | awk '{print $5}'
92571
```

On macOS with a newer Command Line Tools SDK installed, the host build of the build scripts may fail at link time; pointing `SDKROOT` at the 26.5 SDK fixes it.
