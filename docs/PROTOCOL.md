# Reopen protocol, v0 (design)

This is the specification the contracts will implement. Every step marked **(checked off chain)** is exercised by `experiments/01-dispute-check/dispute.mjs`; nothing here is deployed yet.

## Parties and keys

| Party | Key | Where it is checked |
|---|---|---|
| **Source** (the garage, lab or registry that vouches for a record) | ML-DSA-87, registered on chain | EVM: `pqcKeyStatus` when an offer names it, `pqcVerify` on the record in a dispute |
| **Seller** (delivers the record, posts a bond) | ML-DSA-87 for offers and reveals; an EVM account for funds | EVM: `pqcKeyStatus` and `pqcVerify` on every offer and reveal |
| **Buyer** | ML-KEM-1024 + X25519 public keys for sealing; an EVM account for funds | EVM records `sha256(kemPub ‖ xPub)` at purchase; the Native contract checks the keys it is handed against that hash |

The Native contract cannot read the chain's key registry, so the buyer's public keys travel in the dispute payload and are bound by the hash recorded at purchase. **(checked off chain, case 6)**

## Record format

```
record = len:u16 ‖ body ‖ sig
sig    = ML-DSA-87.sign(sourceKey, recordId ‖ body)      (4,627 bytes)
```

The signature covers the record ID, so a genuine report for a different vehicle fails against the ID the offer names. **(case 7)**

## Sealing (seller, off chain)

```
m      ← 32 random bytes                       (seller keeps it)
xEph   ← fresh X25519 secret                   (seller keeps it)
kemCt, ssKem ← ML-KEM-1024.Encaps(buyerKemPub; m)
ssX    ← X25519(xEph, buyerXPub)
kek    ← HKDF-SHA256(ikm = ssKem ‖ ssX, salt = offerId, info = "reopen-v1 kek", 32)
docKey ← 32 random bytes, fresh for this buyer
wrapped ← AES-256-GCM(kek, nonce = 0¹², aad = offerId).Enc(docKey)
ct     ← AES-256-GCM(docKey, nonce, aad = offerId).Enc(record)
```

`kek` depends on both layers, so breaking either one alone (X25519 with a quantum computer, or ML-KEM with a future classical attack) does not open the record. Because each buyer gets a fresh `docKey`, a dispute that makes one copy public exposes that copy only.

## Offer (seller → EVM, ML-DSA-87 signed)

```
offer = { offerId, sourceKey, recordId, price, sellerBond, buyerBond,
          kemCtHash = sha256(kemCt), xEphPub, docKeyHash = sha256(docKey),
          ctHash = sha256(nonce ‖ ct), deliverBy, confirmWindow, revealWindow }
```

The listing is generic. `kemCtHash`, `xEphPub`, `docKeyHash` and `ctHash` are filled in by a second signed message once a buyer has paid, because they depend on that buyer's keys.

## State machine (EVM contract)

```
Listed ──pay──▶ Paid ──deliver──▶ Delivered ──confirm / confirmWindow ends──▶ SellerPaid
                  │                    │
                  │ deliverBy ends     └──dispute──▶ Disputed ──reveal──▶ Revealed ──judge──▶ SellerCheated | BuyerLost
                  ▼                                     │
               Refunded                                 └── revealWindow ends ──▶ SellerCheated
```

- **pay**: the buyer sends `price + buyerBond` in fUSD and the key hash.
- **deliver**: the seller posts `kemCt`, `wrapped`, `nonce`, `ct` and the per-buyer fingerprints, signed. The contract checks `sha256(kemCt) = kemCtHash` and `sha256(nonce ‖ ct) = ctHash` when they are posted, so what the buyer downloads is exactly what the seller signed.
- **dispute**: the buyer only flags. The seller must answer.
- **reveal**: the seller posts `m` and `xEph`, signed. Silence until `revealWindow` ends counts as cheating.
- **judge**: anyone may call it, passing the buyer's public keys and the plaintext the buyer claims. This is the cross-engine step below.

| Outcome | Buyer gets | Seller gets |
|---|---|---|
| SellerPaid | the record | price + seller bond back |
| Refunded (no delivery) | price + buyer bond | seller bond is forfeited to the buyer |
| SellerCheated | price + buyer bond + seller bond | nothing |
| BuyerLost | the record (it was valid) | price + seller bond + buyer bond |

## The judge call (EVM → Native, one transaction)

The EVM contract calls the bridge at `0x0000000000000000000000000000000000000901` synchronously. QoreChain's cross-VM reference says a synchronous call returns the Native contract's answer and "a revert anywhere undoes both sides". The Native contract (Rust, CosmWasm) runs:

1. `sha256(kemPub ‖ xPub) = buyerKeyHash`, or **revert** *(case 6)*
2. `sha256(nonce ‖ ct) = ctHash`, or **revert** *(case 3)*
3. `sha256(Encaps(kemPub; m)) = kemCtHash`, else verdict **SellerCheated** *(case 5)*
4. `X25519.pub(xEph) = xEphPub`, else **SellerCheated**
5. derive `kek`, unwrap `docKey`, check `sha256(docKey) = docKeyHash`, else **SellerCheated**
6. decrypt `ct`; if it fails, **SellerCheated**
7. the result must equal the buyer's claimed plaintext, or **revert** *(case 4)*
8. return `Decrypted`

On `Decrypted` the EVM contract runs `pqcVerify(sourceKey, recordId ‖ body, sig)` on the claimed plaintext. A valid signature means **BuyerLost** *(case 1)*. An invalid one means **SellerCheated** *(cases 2 and 7)*.

Why this split: the EVM has the post-quantum signature precompiles but no ML-KEM, and ML-KEM-1024 in plain Solidity would cost millions of gas. The Native lane runs Rust, where ML-KEM is ordinary code, but has no ML-DSA precompile. Each engine does the half the other cannot.

## Limits taken from the chain

| Limit | Value | Effect on Reopen |
|---|---|---|
| `max_message_size` | 65,536 bytes | The judge payload carries `ct` plus about 3.3 KB of keys and values; records above roughly 24 KB (hex-encoded in JSON) are judged in chunks with a running SHA-256 |
| `max_block_wasm_gas` × `max_tx_wasm_share_bps` | 3,000,000 × 50% = 1,500,000 | The whole judge call must fit; **not measured yet** |
| Bridge allowlist | target must be listed and its code pinned | Needs two governance proposals: store code, then add the target |
| EVM authorisation window | `0x0901` calls are admitted only inside an open window | The judge transaction opens one |
