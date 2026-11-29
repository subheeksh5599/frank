// Gas drip for console accounts. The console's accounts are fresh QoreChain testnet
// accounts made in the visitor's browser; each needs a little QOR to register its
// ML-DSA-87 key, open an EVM window and send Frank transactions. This route sends a
// small amount from a treasury account whose key lives only in the server's
// environment (FRANK_TREASURY_KEY, FRANK_TREASURY_RECOVERY_CODE).
import { NextResponse } from "next/server";
import { deriveAccount, sendQor, type ChainAccount } from "@/lib/console/chain";
import { DEPLOYMENT } from "@/lib/frank/deployment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DRIP_UQOR = 3_000_000n; // 3 QOR covers registration, a window and a few reports
const FULL_ENOUGH = 1_500_000n;
const PER_ADDRESS_MS = 30 * 60 * 1000;
const PER_HOUR = 30;

const recent = new Map<string, number>();
const hourly: number[] = [];
let treasury: Promise<ChainAccount> | null = null;
let queue: Promise<unknown> = Promise.resolve(); // one Native tx at a time keeps the treasury's sequence right

function treasuryAccount(): Promise<ChainAccount> {
  const key = process.env.FRANK_TREASURY_KEY?.trim();
  const code = process.env.FRANK_TREASURY_RECOVERY_CODE?.trim();
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key) || !code) throw new Error("The drip is not configured on this server.");
  treasury ??= deriveAccount(key as `0x${string}`, code);
  return treasury;
}

async function balance(cosmos: string): Promise<bigint> {
  const r = await fetch(`${DEPLOYMENT.rest}/cosmos/bank/v1beta1/balances/${cosmos}/by_denom?denom=uqor`, { cache: "no-store" });
  const j = (await r.json()) as { balance?: { amount?: string } };
  return BigInt(j.balance?.amount ?? "0");
}

export async function GET() {
  try {
    const t = await treasuryAccount();
    return NextResponse.json({ treasury: t.cosmos, uqor: (await balance(t.cosmos)).toString(), dripUqor: DRIP_UQOR.toString() });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 503 });
  }
}

export async function POST(req: Request) {
  let address = "";
  try {
    address = String(((await req.json()) as { address?: unknown }).address ?? "");
  } catch {
    return NextResponse.json({ error: "Send JSON: { address }" }, { status: 400 });
  }
  if (!/^qor1[02-9ac-hj-np-z]{38}$/.test(address)) return NextResponse.json({ error: "Not a qor1 account address." }, { status: 400 });

  const now = Date.now();
  while (hourly.length && now - hourly[0]! > 3_600_000) hourly.shift();
  const last = recent.get(address);
  if (last && now - last < PER_ADDRESS_MS) return NextResponse.json({ error: "This account was funded recently. Try again later." }, { status: 429 });
  if (hourly.length >= PER_HOUR) return NextResponse.json({ error: "The drip is busy. Try again in a few minutes." }, { status: 429 });

  try {
    const t = await treasuryAccount();
    if ((await balance(address)) >= FULL_ENOUGH) return NextResponse.json({ error: "This account already has enough QOR." }, { status: 409 });
    if ((await balance(t.cosmos)) < DRIP_UQOR + 200_000n) {
      return NextResponse.json(
        { error: `The console's drip is empty. Claim test QOR at https://dashboard.qorechain.io/faucet for ${address} (sign-in needed), then press Get ready again.`, empty: true },
        { status: 503 },
      );
    }
    recent.set(address, now);
    hourly.push(now);
    const run = queue.then(() => sendQor(t, address, DRIP_UQOR));
    queue = run.catch(() => undefined);
    const sent = await run;
    return NextResponse.json({ hash: sent.hash, height: sent.height, uqor: DRIP_UQOR.toString(), from: t.cosmos });
  } catch (error) {
    recent.delete(address);
    return NextResponse.json({ error: (error as Error).message }, { status: 502 });
  }
}
