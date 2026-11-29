# Frank · the technical pitch

## The problem

End-to-end encryption means nobody but the recipient can read a message. It also means nobody else can ever check what a message said. When a sealed message carries a threat, a scam or a promise that is later denied, the recipient has a screenshot, and a screenshot proves nothing.

The fix has existed since 2016 under the name *message franking*: the sender commits to each message, and the recipient can later reveal the message plus the opening to a moderator who checks the commitment. One large messenger shipped it. It has two limits that matter here:

- **A company has to check the report.** The commitment is stamped by the messenger's own server, and only that server can verify it.
- **It is not post-quantum.** The deployed scheme and the research schemes that add deniability rely on classical signatures or pairing assumptions.

## What Frank does

Frank is message franking for QoreSeal, checked by a contract and post-quantum end to end.

1. The sender seals each message with QoreSeal in hybrid mode (ML-KEM-1024 + X25519). Inside the envelope sits a random franking key; outside it sits a SHA-256 commitment to the message.
2. The sender signs the commitment, the envelope hash, the recipient and the hash of the previous message with a short-lived ML-DSA-87 **epoch key**. The epoch key is bound on chain to the sender's registered long-term key.
3. The recipient's browser opens the envelope, recomputes the commitment, and refuses to show anything that does not match.
4. To report, the recipient hands the franking key and the text to the `FrankReports` contract, or seals them to a moderator's registered key. The contract checks the commitment and the signature with `pqcVerify` and records the report with its block height.
5. When the epoch expires, the contract stops accepting reports for it, and the sender publishes the epoch key's seed. From then on anyone could forge a message in that epoch, so an old leaked message proves nothing anywhere else.

**Accountable inside the window, deniable after it.** Earlier schemes get deniability from designated-verifier signatures built on classical assumptions. Frank gets it from an expiry that only a chain can enforce, using nothing but ML-DSA-87 and SHA-256.

## Why QoreChain is load-bearing

| QoreChain feature | What Frank uses it for |
|---|---|
| QoreSeal (hybrid ML-KEM-1024 + X25519) | Every message and every sealed report |
| KEM key registry | Recipients' and moderators' sealing keys |
| EVM contracts (`FrankMailbox`) | Delivers every message sealed to its recipient, and holds the X25519 half of each sealing key |
| `pqcKeyStatus` with proof of possession | Binds each epoch key to the sender's registered long-term key |
| `pqcVerify` | Checks every reported message on chain |
| Block height | The report window and the point after which old messages carry no weight |

Remove the chain and the report goes back to being "trust our server".

## Demo beats

1. Alice sends Bob three messages. Each is sealed to the keys Bob published on chain and posted to `FrankMailbox`; the chain holds only ciphertext.
2. Bob's inbox reads them back from the chain and checks each one before showing it.
3. Bob files a sealed report on all three. The contract records it; only the moderator can read the text, and the moderator's browser checks it.
4. Bob edits one word and reports again. Refused.
5. Bob drops the middle message from the report. Refused.
6. Bob claims a message was sent to him by someone else. Refused.
7. The epoch expires and Alice's console publishes its seed. Anyone can now forge an "Alice" message in that epoch, and the contract refuses it, along with every late report.

## Self-estimate against the published judging criteria

| Criterion | Weight | Estimate |
|---|---|---|
| Works as described | 25 | 22 |
| QoreChain tech usage | 25 | 23 |
| Post-quantum correctness | 20 | 18 |
| Originality | 15 | 13 |
| Clarity and UX | 15 | 11 |
| **Total** | **100** | **87** |

Works as described went up: messages now travel on chain and every step runs on the live site. Post-quantum correctness went down one: a judge who knows the field will note that a signature-based report convinces anyone while the epoch is open, which [SECURITY.md](../SECURITY.md#deniability-plainly) states before they do. Originality is capped because franking is a known mechanism and a post-quantum construction exists on paper (see [EVIDENCE.md](EVIDENCE.md#prior-work)); what is new is a working post-quantum system, the contract as verifier and the chain-enforced window. Clarity is the weakest column: lead with "prove what a sealed message said", not with "franking".

## Limits

- Who talks to whom is visible on chain; only content is sealed.
- A franked message gives up deniability for the length of its epoch, toward anyone the recipient shows it to. Short epochs are a setting, not a promise.
- A public report is permanent. Sealed is the default and public needs an extra confirmation.
- Forwarded messages are not traced to their author in v0.

## Day-one checks

| # | Check | Status |
|---|---|---|
| 1 | Protocol rules hold for every honest and dishonest case | Done: 14 reference tests, 42 contract tests, 12 browser tests |
| 2 | One `pqcVerify` per reported message fits a normal transaction | Done: a three-message report used 754,381 gas on testnet |
| 3 | `pqcKeyStatus` returns a registered ML-DSA-87 key with proof of possession for the demo accounts | Done: registered on testnet, `possessionProven = true`, read by `FrankEpochs` |
| 4 | Report gas grows linearly with length and stays practical | Done: about 170,000 gas per extra message, 1.67M for eight ([BENCHMARKS.md](BENCHMARKS.md)) |
