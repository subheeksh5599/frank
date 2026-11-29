# Lue contracts

| Contract | Testnet address | Job |
|---|---|---|
| `LueEpochs` | `0x7646879512c45d24bb4a9d3feea21204b6e1c38b` | Registers ML-DSA-87 epoch keys bound by the account's registered key (`pqcKeyStatus` + `pqcVerify`); stores seeds published after expiry |
| `LueReports` | `0xead69e740e44fe54aa21474d00f61b1db0835e8a` | Checks reports message by message (window, epoch key, `pqcVerify`, order, recipient, and the commitment for public reports) and records them |

```bash
forge test    # 33 tests
```

Foundry's EVM has no QoreChain precompiles, so the tests etch stand-ins at `0x0A01` and `0x0A02`. The `pqcVerify` stand-in accepts a "signature" only if it equals keccak-256 of the key and the exact message bytes, which tests every byte the contracts sign over. Real ML-DSA-87 signatures against the real precompiles are covered by `chain/e2e.ts` on the testnet ([docs/EVIDENCE.md](../docs/EVIDENCE.md#live-run-on-the-testnet)). Deployment is `chain/deploy.mjs`; `chain/verify.mjs` checks the deployed bytecode against this build.

`lib/forge-std` is vendored (MIT / Apache-2.0, licenses inside).
