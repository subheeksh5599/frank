# Frank security model

What Frank promises, what enforces each promise, and what it does not cover. Protocol details are in [PROTOCOL.md](docs/PROTOCOL.md); measured costs are in [BENCHMARKS.md](docs/BENCHMARKS.md).

> **Status:** v0, testnet only, not audited. Contracts are live on `qorechain-diana`, and their bytecode matches this repository's build (`cd chain && npm run verify`). Keys in the web console are testnet keys kept in the browser's storage. Do not reuse them.

## Who might cheat

| Party | Wants to | Can do |
|---|---|---|
| **Sender** | Abuse someone, then deny it, or send text the recipient cannot report | Pick any text, envelope and key; refuse to publish seeds; go offline |
| **Recipient (reporter)** | Frame the sender: change a word, invent a message, cut a conversation to change its meaning, pass off a message sent to someone else | Hold every byte they received; submit any report; collude with others |
| **Moderator** | Learn more than the reports sent to it, or misstate them | Read every sealed report addressed to it |
| **Anyone watching the chain** | Read messages, or prove what someone said months later | Read all calldata and events, run any contract call |

The chain and its precompiles (`pqcVerify`, `pqcKeyStatus`, the PQC and KEM key registries) are trusted to run as documented. ML-DSA-87, ML-KEM-1024, X25519 and SHA-256 are assumed secure.

## Guarantees

Every row names the code that enforces it and a test that fails if it breaks. "Live" means the drill also ran against the deployed contracts, recorded in [EVIDENCE.md](docs/EVIDENCE.md).

| # | Guarantee | Enforced by | Tests |
|---|---|---|---|
| G1 | **The sender cannot deny a reported message while its epoch is open.** The signature is ML-DSA-87 by an epoch key, which the sender's long-term key bound to this account, contract, chain and expiry. | `FrankEpochs.register` (binding checked with `pqcVerify`) and `FrankReports` (`WrongEpochKey`, `SignatureInvalid`) | `test_registersAnEpochBoundByTheLongTermKey`, `test_refusesABindingSignedByAnotherKey`, `test_refusesABindingMadeForAnotherAccount`, `test_refusesABindingFromAnotherDeployment`, `test_refusesABindingForADifferentExpiry`; live |
| G2 | **The long-term key belongs to the account.** It must be in QoreChain's PQC registry as ML-DSA-87, with proof of possession. | `FrankEpochs._longTermKey` (`NoPqcKey`, `NotMlDsa87`, `PossessionNotProven`) | `test_refusesAnAccountWithoutAChainKey`, `test_refusesAKeyWithoutProofOfPossession`, `test_refusesANonMlDsaKey` |
| G3 | **The recipient cannot change a word.** The text must open the sender's commitment `SHA-256(tag ‖ k_f ‖ m)`. | `CommitmentMismatch` (public report); the moderator's re-check (sealed report) | `test_anEditedWordIsRefused`, `test_aWrongFrankingKeyIsRefused`, `testFuzz_anyChangedByteOfTheTextIsRefused` (256 runs); live |
| G4 | **The recipient cannot invent a message.** Any key the sender did not bind is refused, even if the report names the sender's real epoch key. | `WrongEpochKey`, `SignatureInvalid` | `test_aKeyAliceNeverBoundCannotSignAsAlice`, `test_aSignatureByAnUnboundKeyWithTheRightPubIsRefused`; live |
| G5 | **The recipient cannot cut or reorder a conversation.** Each message signs the hash of the one before it. | `OutOfOrder` | `test_droppingTheMiddleMessageIsRefused`, `test_reorderingIsRefused`; live |
| G6 | **Only the recipient can report, and only what was sent to them.** The recipient is under the signature, and the reporting account must be that recipient. | `NotTheRecipient`, `SignatureInvalid` | `test_onlyTheRecipientCanReport`, `test_aMessageClaimedAsSentToSomeoneElseIsRefused`; live |
| G7 | **The signature cannot be moved to another envelope.** The envelope's hash is under the signature. | `SignatureInvalid` | `test_theSignatureMovedToAnotherEnvelopeIsRefused`; live |
| G8 | **The sender cannot show one text and commit to another.** The recipient's browser refuses a message whose envelope does not open to its commitment, before showing it. | `open()` in `web/src/lib/frank/protocol.ts` | `a sender who commits to one text and seals another is rejected before display` (browser and reference tests) |
| G9 | **Message content is readable only by the recipient.** Each message is a QoreSeal hybrid envelope (ML-KEM-1024 and X25519) to keys the recipient published on chain, and the sender's browser checks the KEM registry before sealing. | QoreSeal; `FrankMailbox` holds the X25519 key | `a post round-trips through a sealed delivery, and only its recipient can open it`; mailbox tests |
| G10 | **A sealed report is readable only by its moderator.** The chain still checks signatures, order, recipient and window. | QoreSeal to the moderator's keys; `reportSealed` | `test_sealedReportIsRecordedWithoutTheText`, `test_aSealedReportStillChecksSignaturesAndOrder`, `a sealed report opens only for the moderator`; live |
| G11 | **Old messages stop counting.** Reports after the epoch's last block are refused. Once the sender publishes the epoch seed, anyone can produce a signature that verifies in that epoch, so an old message proves nothing off chain either. | `ReportedAfterExpiry`; `FrankEpochs.publishSeed` (only after expiry, only the owner) | `test_aLateReportIsRefused`, `test_aReportOnTheLastBlockOfTheWindowIsAccepted`, `test_publishesTheSeedOnlyAfterExpiry`, `test_onlyTheOwnerPublishesItsSeed`, `test_aForgeryAfterTheSeedIsPublishedIsRefused`; live |

A refused report never reaches the chain: the console runs it as an `eth_call` first and shows the contract's own error.

## Deniability, plainly

Franking as deployed in messengers uses a MAC under a key only the platform holds, so a reported message convinces the platform and nobody else. Frank has no platform, so it uses signatures. The cost is that **while an epoch is open, a message is publicly verifiable, not only by a moderator.**

- **During the epoch** (600 blocks in the console, about 15 minutes; the sender sets the length), the recipient can show the message and its signature to anyone, on chain or off, and they can check it against the sender's key. A sealed report keeps the text off chain. It does not stop a recipient from showing the message to people privately.
- **A public report is permanent.** Its texts are in a chain event for good. Publishing the seed later makes the signature forgeable, which weakens it as proof, but the record stays. The console defaults to sealed reports, and filing a public report requires ticking "Publish these texts permanently".
- **After expiry, deniability depends on the seed being published.** Until then, the old signature still verifies off chain, although the contract refuses to record it. The console publishes each seed by itself within about half a minute of the epoch closing (on the testnet: closed at block 10,969,209, seed published at 10,969,224), as long as the console is open in the sender's browser; otherwise the Keys page lists the overdue seeds with a **Publish now** button. A sender who never opens the console again leaves the seed unpublished.
- **The moderator can make a sealed report public.** It holds the texts and openings, and the posts are in the report's calldata, so it can prove what was reported. The moderator is trusted not to do that.

Shorter epochs narrow the window, at about 337,000 gas per epoch registration. Making reports convince only a chosen moderator would need a designated-verifier scheme, which v0 does not have.

## Not covered

- **Metadata.** `FrankMailbox` shows who posted to whom, when, and how much. Reports show who reported whom. Only content is hidden.
- **Groups, forwarding and attachments.** Messages are one-to-one, and a forwarded message is not traced to its original author.
- **Several devices and key loss.** Keys live in one browser. A JSON backup exists. There is no recovery or rotation flow beyond registering a new epoch.
- **Moderator decisions.** The contract records that a report passed its checks. What a moderator then does (warn, block, escalate) is outside Frank.
- **Opting out.** A sender who never registers an epoch cannot send franked messages. Frank works only between people who both use it.
- **Side channels and the browser.** Keys in `localStorage` are exposed to anything that can run script on the page. The console is a testnet tool.
- **Audit.** None yet. The contracts are small (3,145 / 4,794 / 893 bytes of runtime code) and have 42 tests, including a fuzz test.

## Reporting a problem

Open an issue on this repository, or for anything sensitive email komasubheeksh@gmail.com with "Frank security" in the subject.
