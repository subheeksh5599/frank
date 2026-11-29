export const REPO_URL = "https://github.com/subheeksh5599/frank";
export const REPO_SLUG = "subheeksh5599/frank";
export const README_URL = `${REPO_URL}#readme`;
export const EVIDENCE_URL = `${REPO_URL}/blob/main/docs/EVIDENCE.md`;
export const PROTOCOL_URL = `${REPO_URL}/blob/main/docs/PROTOCOL.md`;
export const CONSOLE_URL = "/dashboard";

export const SITE_TITLE = "Frank · Proof for sealed messages";
export const SITE_DESCRIPTION = "Prove what a sealed message said. On QoreChain, post-quantum, and only while it matters.";

export const HERO_LABELS = ["Sealed with ML-KEM-1024", "Signed with ML-DSA-87"] as const;

export type Part = { id: string; title: string; tags: string[] };

/** The four parts shown in section 05, in display order (two rows of two). */
export const PARTS: Part[] = [
  { id: "vault", title: "Epochs contract", tags: ["Solidity", "pqcKeyStatus"] },
  { id: "builder", title: "Reports contract", tags: ["Solidity", "pqcVerify"] },
  { id: "guardians", title: "Browser client", tags: ["QoreSeal", "Hybrid"] },
  { id: "proof", title: "Report record", tags: ["Public", "Read-only"] },
];

/** Rule tiles that open a details card on hover; tiles without an entry are plain images. */
export const RULE_DETAILS: Record<string, { title: string; tags: string[] }> = {
  "r-keyless": { title: "Committed text", tags: ["SHA-256", "One opening"] },
  "r-limit": { title: "Signed envelope", tags: ["Envelope hash", "Can't be moved"] },
  "r-delay": { title: "Signed recipient", tags: ["Can't be rerouted"] },
  "r-saved": { title: "Thread order", tags: ["No dropped lines"] },
  "r-rules": { title: "Bound epoch key", tags: ["Long-term key", "Proof of possession"] },
  "r-cancel": { title: "Checked before shown", tags: ["One envelope", "One message"] },
  "r-phonekey": { title: "Report window", tags: ["Block height", "Then closed"] },
  "r-usd": { title: "Sealed report", tags: ["Moderator only"] },
  "r-topup": { title: "Published seed", tags: ["Old leaks", "Prove nothing"] },
};

export const RULE_ROWS: string[][] = [
  ["r-keyless", "r-limit", "r-delay", "r-saved", "r-rules", "r-cancel", "r-freeze", "r-majority"],
  ["r-duress", "r-phonekey", "r-builder", "r-change", "r-usd", "r-proof", "r-mpc", "r-topup"],
];

export const REPORT_STEPS = ["Seal", "Sign", "Open", "Report", "Verify"] as const;

export type Quote = { text: string; highlight: string };

export const QUOTES: Quote[] = [
  { text: "“ A screenshot proves nothing. ”", highlight: "nothing" },
  { text: "“ The words you report are the words that were sent. ”", highlight: "that were sent" },
  { text: "“ Change one word and the chain refuses it. ”", highlight: "refuses" },
  { text: "“ One envelope opens to one message. ”", highlight: "one message" },
  { text: "“ Drop a line from the thread and it fails. ”", highlight: "fails" },
  { text: "“ A stolen ordinary key signs nothing. ”", highlight: "nothing" },
  { text: "“ Only the moderator reads a sealed report. ”", highlight: "the moderator" },
  { text: "“ When the window closes, old leaks prove nothing. ”", highlight: "prove nothing" },
  { text: "“ Every report has a block height. ”", highlight: "block height" },
];

export const NAV_LINKS = [
  { label: "Home", href: "/" },
  { label: "Parts", href: "/#parts" },
  { label: "Guarantee", href: "/#guarantee" },
  { label: "Console", href: "/dashboard" },
] as const;
