# Frank contracts

| Contract | Testnet address | Job |
|---|---|---|
| `FrankEpochs` | `0xa40ba6d5ea2ff3b117f92456aab242941d6f02f4` | Registers ML-DSA-87 epoch keys bound by the account's registered key (`pqcKeyStatus` + `pqcVerify`); stores seeds published after expiry |
| `FrankReports` | `0xcd4f511abacb9967d4fe6720fd1a3df8339d1f7e` | Checks reports message by message (window, epoch key, `pqcVerify`, order, recipient, and the commitment for public reports) and records them |
| `FrankMailbox` | `0xc383754317bc6ccade6bbd17508a5f31689ba700` | Delivers each message as one QoreSeal envelope sealed to the recipient (`Posted` event); holds each account's X25519 key, the second half of the hybrid seal |

```bash
forge test    # 42 tests
```

Foundry's EVM has no QoreChain precompiles, so the tests etch stand-ins at `0x0A01` and `0x0A02`. The `pqcVerify` stand-in accepts a "signature" only if it equals keccak-256 of the key and the exact message bytes, which tests every byte the contracts sign over. Real ML-DSA-87 signatures against the real precompiles are covered by `chain/e2e.ts` on the testnet ([docs/EVIDENCE.md](../docs/EVIDENCE.md#live-run-on-the-testnet)). Deployment is `chain/deploy.mjs`; `chain/verify.mjs` checks the deployed bytecode against this build.

`lib/forge-std` is vendored (MIT / Apache-2.0, licenses inside).
