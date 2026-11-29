# Frank protocol, v0

**Live on the QoreChain testnet (`qorechain-diana`, EVM chain 9800):** `FrankEpochs` at `0xa40ba6d5ea2ff3b117f92456aab242941d6f02f4` `FrankReports` at `0xcd4f511abacb9967d4fe6720fd1a3df8339d1f7e` and `FrankMailbox` at `0xc383754317bc6ccade6bbd17508a5f31689ba700`. Every rule below is enforced by those contracts (33 Foundry tests), by the browser build (11 tests) and by the reference implementation in `experiments/01-franking/frank.mjs` (14 tests). The live run with real signatures is in [EVIDENCE.md](EVIDENCE.md#live-run-on-the-testnet).

## Parties and keys

Every party is a QoreChain account. Its **id** is the account's 20-byte EVM address, left-padded with zeros to 32 bytes.

| Party | Key | Where it lives |
|---|---|---|
| Sender | Long-term ML-DSA-87 key, registered in the chain's PQC registry with proof of possession (`MsgRegisterPQCKey`) | Read by `FrankEpochs` with `pqcKeyStatus`, which must return `registered`, algorithm 1 and `possessionProven = true` |
| Sender | A short-lived ML-DSA-87 **epoch key**, one per epoch | `FrankEpochs`: the key's keccak-256 hash, expiry height and registration block; the key itself in the `EpochRegistered` event |
| Recipient | QoreSeal keys (ML-KEM-1024 + X25519) | ML-KEM-1024 key published in the chain's KEM registry (`MsgRegisterKEMKey`); the sender seals only after reading it back and checking it matches |
| Moderator | QoreSeal keys | Same as a recipient; receives sealed reports |

On this testnet every Native transaction carries a secp256k1 and an ML-DSA-87 signature, and an account sends EVM transactions only inside an *EVM window* it opened with such a transaction. So the same ML-DSA-87 key that `FrankEpochs` trusts also authorises every transaction the account sends.

## 1. Epochs

The sender makes a fresh epoch key from a 32-byte seed and signs a binding with its long-term key:

```
binding = ML-DSA-87.sign(longTermKey, "frank-v1/epoch" ‖ chainId:u64 ‖ FrankEpochs:20 ‖ sender:32 ‖ epochId:u32 ‖ expiresAt:u64 ‖ epochPub)
```

The chain id and the contract's address stop a binding made for one deployment from being replayed on another. `FrankEpochs.register(epochId, expiresAt, epochPub, binding)`, sent by the sender's own account, reads that account's long-term key with `pqcKeyStatus`, requires proof of possession, and checks `binding` with `pqcVerify` once. Reports later only need one signature check per message.

After `expiresAt`, the sender calls `FrankEpochs.publishSeed(epochId, seed)`. Anyone can then derive the epoch secret key and forge messages in that epoch, so an old message carries no weight off chain. Checking that the seed derives the registered public key is done in the browser; the contract only stores it.

## 2. Franking a message

```
k_f      ← 32 random bytes
C        = SHA-256("frank-v1/commit" ‖ k_f ‖ m)
envelope = QoreSeal.seal(mode = hybrid, recipient, plaintext = k_f ‖ m)
envHash  = SHA-256(envelope)
sig      = ML-DSA-87.sign(epochKey, "frank-v1/sign" ‖ C ‖ envHash ‖ recipient ‖ prevHash ‖ epochId:u32)
post     = { envelope, C, sig, prevHash, epochId, sender, recipient }
```

- `prevHash` is `SHA-256(C ‖ envHash)` of the previous message in the conversation, or 32 zero bytes for the first. The chain of `prevHash` values is what stops a report from dropping or reordering messages.
- SHA-256 is used for `C` and `envHash` because the EVM checks it cheaply through the `0x02` precompile.
- The commitment covers the message, and the envelope hash is under the signature, so the sender is bound to exactly one plaintext for this envelope.

## 2b. Delivery

The post `{epochId, C, prevHash, sender, recipient, sig, envelope}` is sealed again, as one hybrid QoreSeal envelope to the recipient's ML-KEM-1024 key (KEM registry) and X25519 key (`FrankMailbox.x25519Of`), and posted with `FrankMailbox.post(recipient, sealed)`. The recipient reads its `Posted` events, opens each one, and checks that the sender inside equals the account that posted it. The signature stays inside the seal, so nobody but the recipient holds it until a report.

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
| 6 | every message was franked to the account filing the report | not sent to the account filing the report |

The contract's errors for these, in order: `ReportedAfterExpiry`, `CommitmentMismatch`, `UnknownEpoch` / `WrongEpochKey`, `SignatureInvalid`, `OutOfOrder`, `NotTheRecipient`. A report covers one sender and one epoch; the reporter passes the epoch key, and the contract checks it against the registered hash.

### Public report

The reporter submits `post`, `k_f` and `m` for each message. All five checks run on chain, and the contract records `(sender, first message hash, count, block)`. The text is public from then on.

### Sealed report (default)

The reporter seals `[(k_f, m), …]` to the moderator's registered key with QoreSeal and submits the sealed blob together with the posts. The contract runs checks 1, 3, 4, 5 and 6 and records the report; the blob is in the `SealedReport` event. The moderator reads the event, decodes the posts from the report's transaction, opens the blob in the browser and runs check 2. Nobody else learns the text. A recipient who edits a word inside a sealed report gets it recorded and then caught by the moderator; the console shows both.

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

## Costs, measured on the testnet

Full tables, including reports of 1 to 8 messages and browser timings: [BENCHMARKS.md](BENCHMARKS.md). Threat model: [SECURITY.md](../SECURITY.md).

| Transaction | Gas used |
|---|---|
| Deploy `FrankEpochs` / `FrankReports` | 734,110 / 1,093,154 |
| `FrankEpochs.register` (one `pqcKeyStatus`, one `pqcVerify`) | 336,696 to 353,736 |
| `FrankEpochs.publishSeed` | 53,608 |
| `FrankReports.reportPublic`, three messages | 737,516 to 754,388 |
| `FrankMailbox.post`, one sealed message (about 8.2 KB) | 229,363 to 246,379 |
| `FrankMailbox.publishKey` | 45,450 |
| `FrankReports.reportSealed`, three messages | 793,898 to 794,150 |

Most of a report's gas is calldata: each message carries a 4,627-byte signature, and the report carries the 2,592-byte epoch key once. QoreChain prices `pqcVerify` at 25,000 gas plus 8 per input byte, about 84,000 per message.

## Not covered

- Delivery through `FrankMailbox` shows who wrote to whom and when. Only content is sealed.
- A public report puts the text on chain permanently, and while the epoch is open anyone can check it, not only a moderator. Use sealed reports (the default) unless the reporter means to publish.
- Forwarded messages are not traced to their original author in v0.
- A recipient can decline to report, and the sender can decline to register epochs; Frank only works between people who both use it.
