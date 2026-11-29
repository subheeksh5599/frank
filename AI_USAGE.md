# AI usage

Frank was built with an AI coding agent (Claude, run through the Hermes agent) working alongside me. This file says who did what.

## What the AI did

- Wrote most of the code: the three Solidity contracts and their Foundry tests, the reference implementation and its tests, the Next.js console, the drip route, and the `chain/` scripts (deploy, bytecode check, live end-to-end run, benchmarks).
- Ran the work on the live testnet: deployed the contracts, ran the end-to-end drills and benchmarks, and recorded every transaction and refusal in `chain/evidence.json` and `chain/bench.json`.
- Researched prior work on message franking and the QoreChain primitives, and wrote the docs: README, `SECURITY.md`, `docs/PROTOCOL.md`, `docs/EVIDENCE.md`, `docs/BENCHMARKS.md`.
- Re-lettered the landing artwork with the scripts in `web/scripts/assets/`.
- Set up CI and the Vercel deployment.

## What I did

- Chose the problem and the track, and rejected the earlier ideas that did not hold up.
- Made the product decisions: identities as real QoreChain accounts, on-chain delivery, sealed reports as the default, no wallet needed to try it.
- Reviewed the work, tested the live site, and asked for fixes when something was wrong or unclear.
- Recorded and narrated the demo video, and handled the submission.

## How the AI's work was checked

- Every protocol rule has a test, and CI runs all 68 tests on every push.
- Every contract address is checked against the source build with `npm run verify`.
- Every figure in the docs comes from a recorded run on the testnet, generated into the docs by script rather than typed by hand.
- The console was clicked through end to end on the live site, against the deployed contracts.

Tools: Claude (Anthropic) through the Hermes agent for code, tests, scripts and docs. No AI model runs inside Frank itself.
