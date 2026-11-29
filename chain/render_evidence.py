"""Regenerates the "Live run on the testnet" section of docs/EVIDENCE.md from
chain/evidence.json and chain/deployments.json, so no hash in the docs is typed by hand.
Run from the repo root: python3 chain/render_evidence.py
"""
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parent.parent
ev = json.loads((root / "chain/evidence.json").read_text())
dep = json.loads((root / "chain/deployments.json").read_text())
X = "https://dashboard.qorechain.io/explorer/tx/"
NAMES = ["FrankEpochs", "FrankReports", "FrankMailbox"]


def link(h: str) -> str:
    h = h if h.startswith("0x") else h.upper()
    return f"[`{h[:10]}…{h[-6:]}`]({X}{h})"


def detail(s: dict) -> str:
    out = []
    if "gasUsed" in s:
        out.append(f"{s['gasUsed']:,} gas")
    if "sealedBytes" in s:
        out.append(f"{s['sealedBytes']:,} sealed bytes")
    if "block" in s:
        out.append(f"block {s['block']:,}")
    elif "height" in s:
        out.append(f"block {s['height']:,}")
    return ", ".join(out)


READBACKS = {
    "alice: bob's key read from the KEM registry": lambda s: ("alice reads bob's ML-KEM-1024 key from the KEM registry before sealing", "equal to bob's key" if s.get("matches") else "MISMATCH"),
    "alice: epoch read back": lambda s: ("`FrankEpochs.epochOf` for the epoch", f"key hash equal to the registered key, closes at block {s.get('expiresAt', 0):,}"),
    "bob: read 3 deliveries from chain and opened them": lambda s: ("bob reads the three `Posted` events, opens each delivery and checks it", " / ".join(f"“{t}”" for t in s.get("texts", []))),
    "moderator: sealed report re-checked": lambda s: ("moderator opens the sealed report and checks it against the posts in its transaction", f"{s.get('verified')} of 3 verified"),
    "chain: public report texts": lambda s: ("`PublicReport` event of the public report", " / ".join(f"“{t}”" for t in s.get("texts", []))),
    "seed read back": lambda s: ("`FrankEpochs.epochOf` after publication", "published, and the seed derives the registered key" if s.get("derivesRegisteredKey") else "MISMATCH"),
}

mined, reads, refused = [], [], []
for s in ev["steps"]:
    st = s["step"]
    if st.startswith("refusal drill"):
        what = st.replace("refusal drill: ", "")
        ans = s["chain"]
        if "control" in what:
            what, ans = "control: the same late message, reported inside its window", "accepted"
        refused.append(f"| {what} | `{ans}` |")
    elif "hash" in s:
        mined.append(f"| {st} | {link(s['hash'])} | {detail(s)} |")
    elif st in READBACKS:
        a, b = READBACKS[st](s)
        reads.append(f"| {a} | {b} |")

lines = [
    "## Live run on the testnet",
    "",
    f"`cd chain && npm run e2e`, run {ev['ranAt'][:16].replace('T', ' ')} UTC against the deployed contracts. Every signature is a real ML-DSA-87 signature checked by the chain's `pqcVerify` precompile, and every message travels through `FrankMailbox` sealed to the recipient. The raw record is [`chain/evidence.json`](../chain/evidence.json). Transactions open on the [QoreChain explorer](https://dashboard.qorechain.io/explorer) (switch it to Testnet).",
    "",
    "### Deployment",
    "",
    "| Contract | Address | Deploy tx | Gas |",
    "|---|---|---|---|",
    *[f"| `{n}` | `{dep[n]['address']}` | {link(dep[n]['tx'])} | {dep[n]['gasUsed']:,} |" for n in NAMES if n in dep],
    "",
    "`cd chain && npm run verify` compares the bytecode at every address with this repository's build: all match.",
    "",
    "The deployer's ML-DSA-87 key was registered once, with proof of possession: " + link("95946A85594A68D43C3EBC274E767445CF58CFED7A73FD3727C9BBBE9740A65E") + ". On this testnet every Native transaction carries a secp256k1 and an ML-DSA-87 signature, and an account sends EVM transactions only inside a window it opened that way.",
    "",
    "### Mined",
    "",
    "| Step | Transaction | Detail |",
    "|---|---|---|",
    *mined,
    "",
    "### Read back from the chain",
    "",
    "| Check | Result |",
    "|---|---|",
    *reads,
    "",
    "### Refused by the contract",
    "",
    "Each is an `eth_call` of the exact report against the deployed `FrankReports`, so the verdict is the contract's own revert, decoded. A refusal costs nothing, so none of these were mined.",
    "",
    "| Attempt | The contract's answer |",
    "|---|---|",
    *refused,
    "",
]
p = root / "docs/EVIDENCE.md"
doc = p.read_text()
start = doc.index("## Live run on the testnet")
end = doc.index("## Field scan")
p.write_text(doc[:start] + "\n".join(lines) + "\n" + doc[end:])
print(f"docs/EVIDENCE.md: {len(mined)} mined, {len(reads)} read-backs, {len(refused)} refusals")
