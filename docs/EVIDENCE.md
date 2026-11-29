# Lue · evidence

Every figure in the README and the other docs, with its source. This is the one file that names existing work, on purpose.

## Prior work

| Work | What it does | How it ended | What Lue takes or changes |
|---|---|---|---|
| Facebook Messenger *Secret Conversations* franking (2016) | Each encrypted message carries a commitment; Facebook's server stamps it, so a report to Facebook can be checked | Shipped at scale; only Facebook can check a report | Same commitment idea; a contract does the check instead of a company |
| Grubbs, Lu, Ristenpart, *Message Franking via Committing Authenticated Encryption*, CRYPTO 2017, https://eprint.iacr.org/2017/664 | Formal definitions: the sender cannot escape a report, the recipient cannot frame the sender | The standard every later scheme cites | Lue's tests are organised around those two properties |
| Dodis, Grubbs, Ristenpart, Woodage, *Fast Message Franking: From Invisible Salamanders to Encryptment*, CRYPTO 2018, https://eprint.iacr.org/2019/016 | Broke Facebook's attachment franking: an AES-GCM ciphertext that opens to a harmless image under one key and an abusive one under another, so the abuse could not be reported | Disclosed and fixed | Lue checks the commitment before anything is shown, and the signature binds one commitment to one envelope |
| Tyagi, Grubbs, Len, Miers, Ristenpart, *Asymmetric Message Franking*, CRYPTO 2019 | Reports convince only the moderator; anyone else could have forged them | Research; built on classical assumptions | Lue's deniability comes from an expiry window and a published seed instead of designated-verifier signatures |
| Issa, Alhaddad, Varia, *Hecate: Abuse Reporting in Secure Messengers with Sealed Sender*, USENIX Security 2022, https://www.usenix.org/conference/usenixsecurity22/presentation/issa | Short-lived signing keys for forward and backward secrecy, source tracing for forwarded messages, works with hidden senders | Research prototype, about 0.2 ms per operation | Lue's epoch keys follow the same idea; source tracing and hidden senders are out of scope for v0 |
| Albertini, Duong, Gueron, Kölbl, Luykx, Schmieg, *How to Abuse and Fix Authenticated Encryption Without Key Commitment*, USENIX Security 2022, https://eprint.iacr.org/2020/1456 | Shows why encryption must commit to its key | Widely cited fix guidance | Lue's commitment plus signed envelope hash gives the same binding at the protocol layer |
| Onion franking, NDSS 2025, https://www.ndss-symposium.org/wp-content/uploads/2025-2729-paper.pdf | Franking for mix-network messaging | Research | Not needed for v0 |

In a search on 28 Nov 2026 I found no post-quantum franking scheme and no scheme where a public contract checks the report.

## QoreChain facts

| Fact | Source |
|---|---|
| `pqcVerify` at `0x…0A01`: "25,000 base + 8 per input byte"; ML-DSA-87 public key 2,592 bytes, signature 4,627 bytes | `qorechain/qorechain-core` · `contracts/interfaces/IQorePQC.sol` |
| `pqcKeyStatus` at `0x…0A02`: 2,500 gas flat; "a contract that verifies an account's signature against the returned pubkey must require possessionProven" | same file |
| QoreSeal 0.1.0 exports `seal`, `open`, `generateSealKeys`, `recipientOf` with `mode: 'hybrid'` (ML-KEM-1024 + X25519) | `npm i @qorechain/qoreseal@0.1.0`, used directly by `experiments/01-franking/lue.mjs` |
| QoreSeal envelopes are not signed; "Sign the envelope … when the sender must be authenticated" | QoreSeal spec, section 10 (Limits) |
| The chain's KEM key registry lives in `qorechain.pqc.v1` | QoreSeal spec, section 6 |
| `pqcVerify` (`0x…0A01`) and `pqcKeyStatus` (`0x…0A02`) are in the testnet's `active_static_precompiles` | `GET /cosmos/evm/vm/v1/params` on `api-testnet.qore.host` |
| Testnet PQC parameters: `hybrid_signature_mode_name: required`, `allow_classical_fallback: false` | `GET /qorechain/pqc/v1/params` |
| Testnet height when the live run finished: 10,962,196 (2026-11-29) | `https://api-testnet.qore.host/cosmos/base/tendermint/v1beta1/blocks/latest` |

## Our measurements

| Claim | How to re-run | Result |
|---|---|---|
| The protocol rules hold for 14 cases, including every refusal | `cd experiments && npm install && npm test` | 14 pass, 0 fail |
| The contracts enforce every rule | `cd contracts && forge test` | 33 pass, 0 fail (one fuzz test, 256 runs) |
| The browser build reaches the same verdicts | `cd web && npm test` | 11 pass, 0 fail |
| A report of three messages, on chain | live run below | 737,516 gas public, 794,150 gas sealed |
| Registering an epoch key, on chain | live run below | 336,828 gas |

## Live run on the testnet

`cd chain && npm run e2e`, run 2026-11-29 09:40 UTC against the deployed contracts. Every signature is a real ML-DSA-87 signature, checked by the chain's `pqcVerify` precompile. The raw record is [`chain/evidence.json`](../chain/evidence.json). Transactions open on the [QoreChain explorer](https://dashboard.qorechain.io/explorer) (switch it to Testnet).

### Deployment

| Contract | Address | Deploy tx | Gas |
|---|---|---|---|
| `LueEpochs` | `0x7646879512c45d24bb4a9d3feea21204b6e1c38b` | [`0x6fe57650…57be85`](https://dashboard.qorechain.io/explorer/tx/0x6fe57650eb0f7e0dd39a69a50f1ef12496d0960a90ffd471adbc4a36b057be85) | 734,110 |
| `LueReports` | `0xead69e740e44fe54aa21474d00f61b1db0835e8a` | [`0x36f2533c…6cbe98`](https://dashboard.qorechain.io/explorer/tx/0x36f2533cf4b4a3b53d891cf2805a4c9530ba6bf1b30bf5e066d9348d676cbe98) | 1,093,154 |

`cd chain && npm run verify` compares the bytecode at both addresses with this repository's build: both match.

### Account setup

On this testnet every Native transaction carries a secp256k1 and an ML-DSA-87 signature, and an account may send EVM transactions only inside a window it opened that way. These ran once for the two e2e accounts, before the run above.

| Step | Transaction |
|---|---|
| deployer (alice): ML-DSA-87 key registered with proof of possession | [`95946A8559…40A65E`](https://dashboard.qorechain.io/explorer/tx/95946A85594A68D43C3EBC274E767445CF58CFED7A73FD3727C9BBBE9740A65E) |
| deployer: EVM window opened (hybrid signature) | [`174417E8F3…E4C0A5`](https://dashboard.qorechain.io/explorer/tx/174417E8F38EE5BFA765114217AD1131B0F63DB0810A837FF2270A403CE4C0A5) |
| bob: funded with 3 QOR by alice | [`08B5E2A2E1…DC3DF8`](https://dashboard.qorechain.io/explorer/tx/08B5E2A2E14EF2DAAE728CAACE780C1165300D3BC90DF6A5AEA2E95509DC3DF8) |
| bob: ML-DSA-87 key registered with proof of possession | [`8C6106E230…260D7F`](https://dashboard.qorechain.io/explorer/tx/8C6106E2306273D71B9B3C1EB03893C0FD07169E20CBD6C737549F7114260D7F) |
| bob: EVM window opened (hybrid signature) | [`9BB1F3634D…7545AD`](https://dashboard.qorechain.io/explorer/tx/9BB1F3634DAEC0A72F2A81195298EFDDE95F3A60D7725511C31E4F8BAE7545AD) |

`node chain/probe.mjs` reads `pqcKeyStatus` for the deployer (registered, algorithm 1, 2,592-byte key, possession proven, equal to the local key) and calls `pqcVerify` with a fresh signature (true) and with one letter of the message changed (false).

### Accepted, mined

| Step | Transaction | Detail |
|---|---|---|
| bob: ML-KEM-1024 key published | [`A88B76E0EB…5A0C07`](https://dashboard.qorechain.io/explorer/tx/A88B76E0EB11E45D7F3F7044400AEDD040D68AC039A593B549CCFBF9355A0C07) | block 10,962,168 |
| alice reads bob's ML-KEM-1024 key from the KEM registry before sealing | read back | equal to bob's key |
| alice: epoch registered | [`0x59eba7e1…bd6fb8`](https://dashboard.qorechain.io/explorer/tx/0x59eba7e103836075923eafd71142f1206a726c34ac2fc03fd2fe037f78bd6fb8) | 336,828 gas, block 10,962,176 |
| `LueEpochs.epochOf(alice, 3)` | read back | key hash equal to the registered key, closes at block 10,962,773 |
| bob opens the three messages | in his process | envelopes of 1,769, 1,773 and 1,765 bytes; signatures of 4,627 bytes |
| bob: public report mined | [`0x63805a70…0615ca`](https://dashboard.qorechain.io/explorer/tx/0x63805a70ec229733205d2a98b1ac5e12b805efdd30cb13d274d864185a0615ca) | 737,516 gas, block 10,962,180 |
| bob: sealed report mined | [`0xa6a3d18c…cb6934`](https://dashboard.qorechain.io/explorer/tx/0xa6a3d18c753546c58a73a7e0631bf0b8f1dc46bd94bef56062c7e57e23cb6934) | 794,150 gas, block 10,962,182 |
| moderator opens the sealed report and checks it against the posts in its transaction | read back | 3 of 3 verified: “Pay me by Friday.”, “Or I post the photos.”, “Last warning.” |
| `PublicReport` event of the public report | read back | the same three texts |
| alice: short epoch registered | [`0x19c5e501…45adbc`](https://dashboard.qorechain.io/explorer/tx/0x19c5e501c1c4977c4bd6ff1b1e7f8ad9b454faf6b2fa36645ab73f23d245adbc) | 336,696 gas, block 10,962,185 |
| alice: seed published | [`0x09f0312d…894110`](https://dashboard.qorechain.io/explorer/tx/0x09f0312da7a4ab16da1cd15f21f700a9b730dc068c5282b39096ef68d3894110) | 53,608 gas, block 10,962,196 |
| `LueEpochs.epochOf(alice, 4)` after publication | read back | published, and the seed derives the registered key |

### Refused by the contract

Each is an `eth_call` of the exact report against the deployed `LueReports`, so the verdict is the contract's own revert, decoded. A refusal costs nothing, so none of these were mined.

| Attempt | The contract's answer |
|---|---|
| edited word | `CommitmentMismatch(0)` |
| middle message dropped | `OutOfOrder(1)` |
| first two swapped | `OutOfOrder(1)` |
| claimed as sent to carol | `SignatureInvalid(0)` |
| signature moved to another envelope | `SignatureInvalid(0)` |
| key alice never bound | `WrongEpochKey()` |
| signature by an unbound key, with alice's real epoch key named | `SignatureInvalid(0)` |
| filed by someone who is not the recipient | `NotTheRecipient(0)` |
| control: the same late message, reported inside its window | accepted |
| reported after the epoch closed | `ReportedAfterExpiry(10962193)` |
| forgery with the published seed | `ReportedAfterExpiry(10962193)` |

## Field scan

On 28 Nov 2026 I read 234 public QoreChain project pages. Searches for "franking", "verifiable decryption", "forward secrecy", "post-compromise" and "homomorphic" returned no matches.

| Project | Closest practice | Gap |
|---|---|---|
| project-01 | Encrypted invoices and documents, prekey bundles bound by ML-DSA-87, a double ratchet, delivery receipts on chain | Proves a document was delivered, not what it said |
| project-02 | Data room with epoch keys that cut off evicted members | Revocation, no reporting |
| project-03 | Encrypted messaging between wallets | No way to prove a message's content to anyone |
