# Lue protocol, v0 (design)

Every rule below is exercised by `experiments/01-franking/lue.mjs` and its 14 tests. No contract is deployed yet.

## Parties and keys

| Party | Key | Where it lives |
|---|---|---|
| Sender | Long-term ML-DSA-87 key, registered on chain with proof of possession | Read on chain with `pqcKeyStatus`, which must return `possessionProven = true` |
| Sender | A short-lived ML-DSA-87 **epoch key**, one per epoch | `LueEpochs` contract: public key, expiry height, binding signature |
| Recipient | QoreSeal keys (ML-KEM-1024 + X25519) | ML-KEM key in the chain's KEM registry; X25519 key from a signed recipient card |
| Moderator | QoreSeal keys | Same as a recipient; receives sealed reports |

## 1. Epochs

The sender makes a fresh epoch key from a 32-byte seed and signs a binding with its long-term key:

```
binding = ML-DSA-87.sign(longTermKey, "lue-frank-v1/epoch" ‖ sender ‖ epochId:u32 ‖ expiresAt:u64 ‖ epochPub)
```

`LueEpochs.register(epochId, expiresAt, epochPub, binding)` reads the sender's long-term key with `pqcKeyStatus`, requires proof of possession, and checks `binding` with `pqcVerify` once. Reports later only need one signature check per message.

After `expiresAt`, the sender calls `LueEpochs.publishSeed(epochId, seed)`. Anyone can then derive the epoch secret key and forge messages in that epoch, so an old message carries no weight off chain. Checking that the seed derives the registered public key is done in the browser; the contract only stores it.

## 2. Franking a message

```
k_f      ← 32 random bytes
C        = SHA-256("lue-frank-v1/commit" ‖ k_f ‖ m)
envelope = QoreSeal.seal(mode = hybrid, recipient, plaintext = k_f ‖ m)
envHash  = SHA-256(envelope)
sig      = ML-DSA-87.sign(epochKey, "lue-frank-v1/sign" ‖ C ‖ envHash ‖ recipient ‖ prevHash ‖ epochId:u32)
post     = { envelope, C, sig, prevHash, epochId, sender, recipient }
```

- `prevHash` is `SHA-256(C ‖ envHash)` of the previous message in the conversation, or 32 zero bytes for the first. The chain of `prevHash` values is what stops a report from dropping or reordering messages.
- SHA-256 is used for `C` and `envHash` because the EVM checks it cheaply through the `0x02` precompile.
- The commitment covers the message, and the envelope hash is under the signature, so the sender is bound to exactly one plaintext for this envelope.

## 3. Opening (recipient's browser)

1. `QoreSeal.open` the envelope and split `k_f ‖ m`.
2. Recompute `C`. If it differs, **reject before showing anything**.
3. Check the epoch binding against the sender's long-term key, then `sig` against the epoch key.

## 4. Reporting

A report is a run of one or more consecutive messages. For each message the contract checks:

| # | Check | Refusal |
|---|---|---|
| 1 | `block.number ≤ expiresAt` of the message's epoch | reported after its epoch expired |
| 2 | `SHA-256(tag ‖ k_f ‖ m) = C` | text does not match the sender's commitment |
| 3 | epoch key registered and bound (done once at `register`) | epoch key is not bound to the sender |
| 4 | `pqcVerify(epochPub, sig, signBytes)` | sender signature does not verify |
| 5 | `prevHash` equals the hash of the previous item | does not follow message *n* in the conversation |

### Public report

The reporter submits `post`, `k_f` and `m` for each message. All five checks run on chain, and the contract records `(sender, first message hash, count, block)`. The text is public from then on.

### Sealed report (default)

The reporter seals `[(k_f, m), …]` to the moderator's registered key with QoreSeal and submits the sealed blob together with the posts. The contract runs checks 1, 3, 4 and 5 and records the report. The moderator opens the blob in the browser and runs check 2. Nobody else learns the text.

## Guarantees and where they come from

| Guarantee | Comes from | Test |
|---|---|---|
| The recipient cannot change a word | check 2, the commitment | `an edited word is refused` |
| The recipient cannot reuse the signature on another envelope | `envHash` under the signature | `the sender's signature moved onto a different envelope is refused` |
| The recipient cannot pass a message off as sent to someone else | recipient under the signature | `a message franked to bob cannot be reported as if carol received it` |
| The sender cannot commit to one text and seal another | step 3.2 | `a sender who commits to one text and seals another is rejected before anything is shown` |
| A key the sender never bound cannot sign as the sender | the epoch binding | `a key not bound by the sender cannot sign as the sender` |
| A report cannot drop or reorder messages | the `prevHash` chain | `dropping the middle message from a report is refused`, `reordering messages in a report is refused` |
| Old messages carry no weight once the window closes | expiry + published seed | `a report filed after the epoch expired is refused`, `once the epoch key seed is published, anyone can forge a frank that verifies cryptographically` |
| A sealed report is readable only by the moderator | QoreSeal to the moderator's key | `a sealed report opens only for the moderator, who can verify it` |

## Costs from the chain's own figures

QoreChain's `IQorePQC` interface prices `pqcVerify` at 25,000 gas plus 8 per input byte and `pqcKeyStatus` at 2,500. One per-message check passes a 2,592-byte public key, a 4,627-byte signature and about 140 bytes of message, which comes to roughly **84,000 gas per message** by that formula. Not measured yet.

## Not covered

- The account that posts a message on chain is visible, so who talks to whom is public. Only the content is sealed.
- Forwarded messages are not traced to their original author in v0.
- A recipient can decline to report, and the sender can decline to register epochs; Lue only works between people who both use it.
