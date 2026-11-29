# Frank · evidence

Every figure in the README and the other docs, with its source. This is the one file that names existing work, on purpose.

## Prior work

| Work | What it does | How it ended | What Frank takes or changes |
|---|---|---|---|
| Facebook Messenger *Secret Conversations* franking (2016) | Each encrypted message carries a commitment; Facebook's server stamps it, so a report to Facebook can be checked | Shipped at scale; only Facebook can check a report | Same commitment idea; a contract does the check instead of a company |
| Grubbs, Lu, Ristenpart, *Message Franking via Committing Authenticated Encryption*, CRYPTO 2017, https://eprint.iacr.org/2017/664 | Formal definitions: the sender cannot escape a report, the recipient cannot frame the sender | The standard every later scheme cites | Frank's tests are organised around those two properties |
| Dodis, Grubbs, Ristenpart, Woodage, *Fast Message Franking: From Invisible Salamanders to Encryptment*, CRYPTO 2018, https://eprint.iacr.org/2019/016 | Broke Facebook's attachment franking: an AES-GCM ciphertext that opens to a harmless image under one key and an abusive one under another, so the abuse could not be reported | Disclosed and fixed | Frank checks the commitment before anything is shown, and the signature binds one commitment to one envelope |
| Tyagi, Grubbs, Len, Miers, Ristenpart, *Asymmetric Message Franking*, CRYPTO 2019, https://eprint.iacr.org/2019/565 | Reports convince only the moderator; anyone else could have forged them | Research, with a Python prototype for direct messages; classical assumptions | Frank's deniability comes from an expiry window and a published seed instead of designated-verifier signatures |
| Issa, Alhaddad, Varia, *Hecate: Abuse Reporting in Secure Messengers with Sealed Sender*, USENIX Security 2022, https://www.usenix.org/conference/usenixsecurity22/presentation/issa | Short-lived signing keys for forward and backward secrecy, source tracing for forwarded messages, works with hidden senders | Research prototype, about 0.2 ms per operation | Frank's epoch keys follow the same idea; source tracing and hidden senders are out of scope for v0 |
| Albertini, Duong, Gueron, Kölbl, Luykx, Schmieg, *How to Abuse and Fix Authenticated Encryption Without Key Commitment*, USENIX Security 2022, https://eprint.iacr.org/2020/1456 | Shows why encryption must commit to its key | Widely cited fix guidance | Frank's commitment plus signed envelope hash gives the same binding at the protocol layer |
| Tyagi, Miers, Ristenpart, *Traceback for End-to-End Encrypted Messaging*, CCS 2019, https://eprint.iacr.org/2019/981 | Finds the original sender of a forwarded message from one report | Research library and server, with benchmarks | Forward tracing is out of scope for v0 |
| *Asymmetric Group Message Franking*, 2023, https://eprint.iacr.org/2023/332 | First formal franking for group chats | Paper, classical (DDH) | Frank is one-to-one; groups are future work |
| Onion franking, NDSS 2025, https://www.ndss-symposium.org/wp-content/uploads/2025-2729-paper.pdf | Franking for mix-network messaging | Research | Not needed for v0 |
| *Transcript Franking for Encrypted Messaging*, 2025, https://arxiv.org/abs/2507.19391 | Reports a subset of a conversation; moderators verify the messages and their order and causality. Notes that deployed reporting sends several messages while earlier theory covered one | Paper with constructions | The closest formal model to Frank's report: Frank's `prevHash` chain is what makes a multi-message report order-checked (`OutOfOrder`) |
| Gregoire, Schell, Eskandarian, *Third-Party Moderation of Abuse Reports … with Multiple Moderators*, 2026, https://eprint.iacr.org/2026/010 | Lets users choose moderators; defines deniability toward the platform and toward other moderators | Paper | Frank's sealed report picks its moderator per report; Frank does not give deniability toward the chain while an epoch is open (see [SECURITY.md](../SECURITY.md#deniability-plainly)) |
| Gregoire, Keegan, Eskandarian, *Abuse Reporting and Enforcement for Third-Party Moderators in Private Messaging*, 2026, https://eprint.iacr.org/2026/882 | Credentials and revocation so a moderator's decision is enforced without the platform | Preprint | Frank records that a report passed its checks; enforcing a decision is out of scope for v0 |
| Gonzalez-Thauvin, Hashimoto, *Asymmetric Message Franking in the Plain Model*, CRYPTO 2026, https://eprint.iacr.org/2026/1094 | Generic construction of asymmetric franking, including a post-quantum variant from LWE | Paper; the post-quantum variant is a feasibility result | The only post-quantum franking construction I found. Frank is a working post-quantum system built from standard primitives (ML-DSA-87, ML-KEM-1024, SHA-256) rather than a new scheme |

In searches on 28 and 29 Nov 2026 (IACR ePrint for "franking", arXiv, the web) the only post-quantum franking work I found was the LWE feasibility result above, with no implementation, and I found no scheme where a public contract checks the report. That is a search result, not a claim to be first.

### Verifiable messages in web3

| Work | What it proves | Difference from Frank |
|---|---|---|
| ZK Email, https://docs.zk.email/architecture | Fields of a DKIM-signed email, in zero knowledge | Proves what a mail server signed, not what an end-to-end encrypted sender wrote |
| TLSNotary, https://tlsnotary.org | What a web server sent in a TLS session, with selective reveal | Trust rests on the notary that witnessed the session; no sender-bound signature |
| XMTP consent, https://xmtp.org/sdk/consent | Allow and deny lists that route unknown senders to a requests inbox | Spam control without reading content; no report anyone can verify |

## QoreChain facts

| Fact | Source |
|---|---|
| `pqcVerify` at `0x…0A01`: "25,000 base + 8 per input byte"; ML-DSA-87 public key 2,592 bytes, signature 4,627 bytes | `qorechain/qorechain-core` · `contracts/interfaces/IQorePQC.sol` |
| `pqcKeyStatus` at `0x…0A02`: 2,500 gas flat; "a contract that verifies an account's signature against the returned pubkey must require possessionProven" | same file |
| QoreSeal 0.1.0 exports `seal`, `open`, `generateSealKeys`, `recipientOf` with `mode: 'hybrid'` (ML-KEM-1024 + X25519) | `npm i @qorechain/qoreseal@0.1.0`, used directly by `experiments/01-franking/frank.mjs` |
| QoreSeal envelopes are not signed; "Sign the envelope … when the sender must be authenticated" | QoreSeal spec, section 10 (Limits) |
| The chain's KEM key registry lives in `qorechain.pqc.v1` | QoreSeal spec, section 6 |
| `pqcVerify` (`0x…0A01`) and `pqcKeyStatus` (`0x…0A02`) are in the testnet's `active_static_precompiles` | `GET /cosmos/evm/vm/v1/params` on `api-testnet.qore.host` |
| Testnet PQC parameters: `hybrid_signature_mode_name: required`, `allow_classical_fallback: false` | `GET /qorechain/pqc/v1/params` |
| Testnet height when the live run finished: 10,966,701 (2026-11-29) | `https://api-testnet.qore.host/cosmos/base/tendermint/v1beta1/blocks/latest` |

## Our measurements

| Claim | How to re-run | Result |
|---|---|---|
| The protocol rules hold for 14 cases, including every refusal | `cd experiments && npm install && npm test` | 14 pass, 0 fail |
| The contracts enforce every rule | `cd contracts && forge test` | 42 pass, 0 fail (one fuzz test, 256 runs) |
| The browser build reaches the same verdicts | `cd web && npm test` | 12 pass, 0 fail |
| A report of three messages, on chain | live run below | 754,381 gas public, 793,910 gas sealed |
| Delivering one message through `FrankMailbox` | live run below | about 229,000 to 246,000 gas for an 8.2 KB sealed post |
| Registering an epoch key, on chain | live run below | 336,780 to 353,880 gas |

## Live run on the testnet

`cd chain && npm run e2e`, run 2026-11-29 11:30 UTC against the deployed contracts. Every signature is a real ML-DSA-87 signature checked by the chain's `pqcVerify` precompile, and every message travels through `FrankMailbox` sealed to the recipient. The raw record is [`chain/evidence.json`](../chain/evidence.json). Transactions open on the [QoreChain explorer](https://dashboard.qorechain.io/explorer) (switch it to Testnet).

### Deployment

| Contract | Address | Deploy tx | Gas |
|---|---|---|---|
| `FrankEpochs` | `0xa40ba6d5ea2ff3b117f92456aab242941d6f02f4` | [`0x95865649…f55011`](https://dashboard.qorechain.io/explorer/tx/0x95865649521baa45a686e0bcc62d1ba0018f0d5cbfc5aa02ed80876444f55011) | 733,234 |
| `FrankReports` | `0xcd4f511abacb9967d4fe6720fd1a3df8339d1f7e` | [`0xcd478eb5…47a064`](https://dashboard.qorechain.io/explorer/tx/0xcd478eb5f5a1ed06e4998edd2850ab9f2dc81e68738fee65208dffe41d47a064) | 1,091,417 |
| `FrankMailbox` | `0xc383754317bc6ccade6bbd17508a5f31689ba700` | [`0x1f89416a…70eeb9`](https://dashboard.qorechain.io/explorer/tx/0x1f89416a37efbcc0c8988ae2eb489624b626cfca9b0ea8f281cac7476670eeb9) | 246,336 |

`cd chain && npm run verify` compares the bytecode at every address with this repository's build: all match.

The deployer's ML-DSA-87 key was registered once, with proof of possession: [`95946A8559…40A65E`](https://dashboard.qorechain.io/explorer/tx/95946A85594A68D43C3EBC274E767445CF58CFED7A73FD3727C9BBBE9740A65E). On this testnet every Native transaction carries a secp256k1 and an ML-DSA-87 signature, and an account sends EVM transactions only inside a window it opened that way.

### Mined

| Step | Transaction | Detail |
|---|---|---|
| bob: EVM window opened | [`404727F7CF…B8850D`](https://dashboard.qorechain.io/explorer/tx/404727F7CF45F074A55D2D99DD1EE9E97C4FF9AD5509349DC54DD0E5A4B8850D) | block 10,966,644 |
| bob: ML-KEM-1024 key published | [`85DD91B311…18E444`](https://dashboard.qorechain.io/explorer/tx/85DD91B31155697763DA7210E37A58D322747DE3C34F26BEB32704DC4E18E444) | block 10,966,652 |
| alice: epoch registered | [`0xf436cc45…28e701`](https://dashboard.qorechain.io/explorer/tx/0xf436cc452d9747140a1f94c80ab52354992d45d0e6624d1abfb789cafc28e701) | 353,880 gas, block 10,966,661 |
| bob: X25519 key published on FrankMailbox | [`0x24dee821…72884a`](https://dashboard.qorechain.io/explorer/tx/0x24dee821678edf32d82abebd5efb09db31d007135c56cf869d6128d69572884a) | 45,450 gas, block 10,966,665 |
| alice: message 1 delivered on FrankMailbox | [`0x8c97c1e1…63b853`](https://dashboard.qorechain.io/explorer/tx/0x8c97c1e18ab1b3ea442aec35d37ec51ac7faa0c2660c9b0fa171f0b56263b853) | 246,379 gas, 8,250 sealed bytes, block 10,966,669 |
| alice: message 2 delivered on FrankMailbox | [`0x7a9b0168…8bb49d`](https://dashboard.qorechain.io/explorer/tx/0x7a9b01683dc4b7fdaf16f57d74dd405b85f42970f32bef0e0bacbbfed38bb49d) | 229,387 gas, 8,254 sealed bytes, block 10,966,672 |
| alice: message 3 delivered on FrankMailbox | [`0x09103312…18fd8b`](https://dashboard.qorechain.io/explorer/tx/0x09103312a4c53492381b3b3726db4b5dd783bb74a0f4989349b50418b918fd8b) | 229,363 gas, 8,246 sealed bytes, block 10,966,675 |
| bob: public report mined | [`0xf106c269…a5cc15`](https://dashboard.qorechain.io/explorer/tx/0xf106c269b98e82d132dd2da9d05cfdb48ed44c0c73a73e5160a9f49c06a5cc15) | 754,381 gas, block 10,966,682 |
| bob: sealed report mined | [`0x0827753f…1fb900`](https://dashboard.qorechain.io/explorer/tx/0x0827753fd2ddd79db422c31c343348e535934e7ec9d933d213abe545891fb900) | 793,910 gas, 2,024 sealed bytes, block 10,966,685 |
| alice: short epoch registered | [`0x4c8e1364…2e3338`](https://dashboard.qorechain.io/explorer/tx/0x4c8e136402807b96040faf384c83175bc3563d29e540eb4ddd41762a3f2e3338) | 336,780 gas, block 10,966,688 |
| alice: seed published | [`0x5ccb599d…8921d5`](https://dashboard.qorechain.io/explorer/tx/0x5ccb599dd40fa3898b818a68ea2600845edad427fd8c25441fe1b1f6928921d5) | 53,608 gas, block 10,966,701 |

### Read back from the chain

| Check | Result |
|---|---|
| alice reads bob's ML-KEM-1024 key from the KEM registry before sealing | equal to bob's key |
| `FrankEpochs.epochOf` for the epoch | key hash equal to the registered key, closes at block 10,967,258 |
| bob reads the three `Posted` events, opens each delivery and checks it | “Pay me by Friday.” / “Or I post the photos.” / “Last warning.” |
| moderator opens the sealed report and checks it against the posts in its transaction | 3 of 3 verified |
| `PublicReport` event of the public report | “Pay me by Friday.” / “Or I post the photos.” / “Last warning.” |
| `FrankEpochs.epochOf` after publication | published, and the seed derives the registered key |

### Refused by the contract

Each is an `eth_call` of the exact report against the deployed `FrankReports`, so the verdict is the contract's own revert, decoded. A refusal costs nothing, so none of these were mined.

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
| control: the same late message, reported inside its window | `accepted` |
| reported after the epoch closed | `ReportedAfterExpiry(10966696)` |
| forgery with the published seed | `ReportedAfterExpiry(10966696)` |

## Field scan

On 28 Nov 2026 I read 234 public QoreChain project pages. Searches for "franking", "verifiable decryption", "forward secrecy", "post-compromise" and "homomorphic" returned no matches.

| Project | Closest practice | Gap |
|---|---|---|
| project-01 | Encrypted invoices and documents, prekey bundles bound by ML-DSA-87, a double ratchet, delivery receipts on chain | Proves a document was delivered, not what it said |
| project-02 | Data room with epoch keys that cut off evicted members | Revocation, no reporting |
| project-03 | Encrypted messaging between wallets | No way to prove a message's content to anyone |
