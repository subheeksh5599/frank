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
| Testnet height when these docs were written: 10,922,840 (2026-11-28 17:46 UTC) | `https://api-testnet.qore.host/cosmos/base/tendermint/v1beta1/blocks/latest` |

## Our measurements

| Claim | How to re-run | Result |
|---|---|---|
| The protocol rules hold for 14 cases, including every refusal | `cd experiments && npm install && npm test` | 14 pass, 0 fail |
| Per-message on-chain check cost | formula from `IQorePQC.sol` | about 84,000 gas, not measured |

## Field scan

On 28 Nov 2026 I read 234 public QoreChain project pages. Searches for "franking", "verifiable decryption", "forward secrecy", "post-compromise" and "homomorphic" returned no matches.

| Project | Closest practice | Gap |
|---|---|---|
| project-01 | Encrypted invoices and documents, prekey bundles bound by ML-DSA-87, a double ratchet, delivery receipts on chain | Proves a document was delivered, not what it said |
| project-02 | Data room with epoch keys that cut off evicted members | Revocation, no reporting |
| project-03 | Encrypted messaging between wallets | No way to prove a message's content to anyone |
