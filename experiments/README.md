# Experiments

Day-one checks for Frank, with their real output. Nothing here touches the chain; the live run is `chain/e2e.ts`.

## 01 · Franking, off chain

`01-franking/frank.mjs` is the reference implementation of [the protocol](../docs/PROTOCOL.md): QoreSeal hybrid envelopes from `@qorechain/qoreseal` 0.1.0, ML-DSA-87 from `@noble/post-quantum`, SHA-256 from `@noble/hashes`. `verifyReport` mirrors what the deployed `FrankReports` contract checks. `01-franking/frank.test.mjs` runs every honest and dishonest case.

```
$ cd experiments && npm install && npm test
✔ the recipient opens a franked message and sees the committed text (0.537667ms)
✔ a single message is verified on report (5.078084ms)
✔ a run of three consecutive messages is verified on report (14.283625ms)
✔ an edited word is refused (0.20375ms)
✔ the sender's signature moved onto a different envelope is refused (11.137417ms)
✔ a message franked to bob cannot be reported as if carol received it (4.683791ms)
✔ a sender who commits to one text and seals another is rejected before anything is shown (13.708125ms)
✔ a key not bound by the sender cannot sign as the sender (18.886042ms)
✔ dropping the middle message from a report is refused (9.512917ms)
✔ reordering messages in a report is refused (10.012625ms)
✔ a report filed after the epoch expired is refused (0.095542ms)
✔ once the epoch key seed is published, anyone can forge a frank that verifies cryptographically (17.027459ms)
✔ a sealed report opens only for the moderator, who can verify it (17.509916ms)
✔ signatures are ML-DSA-87 and envelopes are hybrid QoreSeal (2.452292ms)
ℹ tests 14
ℹ pass 14
ℹ fail 0
```

Timings vary from run to run. In the tests, identities are named strings hashed to 32 bytes and block height is a number passed in; on chain both come from the EVM (`msg.sender`, `block.number`) and the long-term key from `pqcKeyStatus`.
