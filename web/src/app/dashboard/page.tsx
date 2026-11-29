"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/console/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/console/ui/card";
import { Badge } from "@/components/console/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/console/ui/table";
import { toast } from "@/components/console/ui/toast";
import { TxLink, blocksToTime } from "@/components/console/bits";
import { DEPLOYMENT } from "@/lib/frank/deployment";
import { useConsole } from "@/lib/console/store";

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="num text-2xl">{value}</CardTitle>
        {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
      </CardHeader>
    </Card>
  );
}

/** The console's gas drip: what is left, and how many three-person setups that covers (about 9 QOR each). */
function useDrip() {
  const [d, setD] = useState<{ qor: number; setups: number } | "off" | null>(null);
  useEffect(() => {
    const load = () =>
      fetch("/api/drip", { cache: "no-store" })
        .then((r) => r.json())
        .then((j: { uqor?: string }) => setD(j.uqor ? { qor: Number(BigInt(j.uqor) / 10_000n) / 100, setups: Number(BigInt(j.uqor) / 9_000_000n) } : "off"))
        .catch(() => setD("off"));
    load();
    const t = window.setInterval(load, 60_000);
    return () => window.clearInterval(t);
  }, []);
  return d;
}

export default function OverviewPage() {
  const drip = useDrip();
  const s = useConsole();
  const height = s.chain.height;
  const openEpochs = useMemo(() => s.epochs.filter((e) => height !== null && e.expiresAt >= height && !e.published).length, [s.epochs, height]);
  const verified = s.reports.filter((r) => r.ok).length;

  const quickStart = async () => {
    try {
      await s.quickStart();
      toast.add({ title: "Ready", description: "Alice, Bob and the moderator have their ML-DSA-87 and ML-KEM-1024 keys on chain, and Alice has an epoch registered on FrankEpochs.", type: "success" });
    } catch (error) {
      toast.add({ title: "Refused", description: error instanceof Error ? error.message : String(error), type: "error" });
    }
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={Object.keys(s.busy).length > 0} onClick={() => void quickStart()}>
          {Object.keys(s.busy).length > 0 ? `Working: ${Object.entries(s.busy).map(([n, w]) => `${n} ${w}`).join(", ")}…` : "Set up Alice, Bob and a moderator"}
        </Button>
        <Button render={<a href="/dashboard/compose" />} nativeButton={false} variant="outline">
          Seal a message
        </Button>
        <Button render={<a href="/dashboard/report" />} nativeButton={false} variant="outline">
          File a report
        </Button>
        <div className="flex-1" />
        <Button
          onClick={() => {
            if (window.confirm("Delete every key, message and report stored in this browser?")) s.removeAll();
          }}
          variant="ghost"
        >
          Wipe this browser
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Testnet block" sub={s.chain.blockSeconds ? `about ${s.chain.blockSeconds.toFixed(1)} s per block` : "measuring block time…"} value={height === null ? "—" : height.toLocaleString()} />
        <Stat label="Accounts in this browser" value={String(s.identities.length)} sub={`${Object.values(s.accountViews).filter((v) => v.pqc === "this key").length} with a registered PQC key`} />
        <Stat label="Open epochs" value={String(openEpochs)} sub={`${s.epochs.filter((e) => e.published).length} seeds published`} />
        <Stat label="Reports on chain" value={s.chainReports === null ? "—" : String(s.chainReports.length)} sub={`${verified} recorded, ${s.reports.length - verified} refused from this browser`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader>
            <CardTitle>Activity</CardTitle>
            <CardDescription>Everything this browser did, newest first.</CardDescription>
          </CardHeader>
          <CardContent>
            {s.log.length === 0 ? (
              <div className="text-sm text-muted-foreground">Nothing yet. Start with “Set up Alice, Bob and a moderator”.</div>
            ) : (
              <div className="max-h-[28rem] overflow-y-auto overscroll-contain">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-24">Kind</TableHead>
                      <TableHead>What happened</TableHead>
                      <TableHead className="w-24 text-right">Time</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {s.log.map((entry, i) => (
                      <TableRow key={`${entry.at}-${i}`}>
                        <TableCell>
                          <Badge variant={entry.ok ? "secondary" : "destructive"}>{entry.kind}</Badge>
                        </TableCell>
                        <TableCell className="whitespace-normal text-sm">
                          {entry.text}
                          {entry.tx && (
                            <div>
                              <TxLink hash={entry.tx} />
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="num text-right text-xs text-muted-foreground">{new Date(entry.at).toLocaleTimeString()}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Chain</CardTitle>
            <CardDescription>Read live from the QoreChain testnet every 6 s.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <Row k="Chain id" v={s.chain.chainId ?? "—"} />
            <Row k="Latest block" v={height === null ? "—" : height.toLocaleString()} />
            <Row k="Block time" v={s.chain.time ? new Date(s.chain.time).toLocaleTimeString() : "—"} />
            <Row k="Signature mode" v={s.chain.pqc ? `hybrid ${s.chain.pqc.hybrid}` : "—"} />
            <Row k="Default PQ signature" v={s.chain.pqc?.algo ?? "—"} />
            <Row k="600-block epoch lasts" v={s.chain.blockSeconds === null ? "measuring" : blocksToTime(600, s.chain.blockSeconds)} />
            {s.chain.error && <div className="text-xs text-destructive">{s.chain.error}</div>}
            <Row k="FrankEpochs" v={`${DEPLOYMENT.FrankEpochs.address.slice(0, 10)}…${DEPLOYMENT.FrankEpochs.address.slice(-6)}`} />
            <Row k="FrankReports" v={`${DEPLOYMENT.FrankReports.address.slice(0, 10)}…${DEPLOYMENT.FrankReports.address.slice(-6)}`} />
            <Row k="FrankMailbox" v={`${DEPLOYMENT.FrankMailbox.address.slice(0, 10)}…${DEPLOYMENT.FrankMailbox.address.slice(-6)}`} />
            <Row k="Gas drip" v={drip === null ? "—" : drip === "off" ? "not configured" : `${drip.qor.toLocaleString()} QOR · about ${drip.setups} setup${drip.setups === 1 ? "" : "s"}`} />
            {drip !== null && drip !== "off" && drip.setups < 1 && (
              <div className="text-xs text-destructive">
                The drip is empty. Claim test QOR at <a className="underline" href="https://dashboard.qorechain.io/faucet" rel="noreferrer" target="_blank">dashboard.qorechain.io/faucet</a> for each account (shown on Keys), then press Get ready.
              </div>
            )}
            <div className="mt-2 text-xs text-muted-foreground">
              FrankReports refuses any report filed after its epoch&apos;s last block. Both contracts call QoreChain&apos;s <code>pqcVerify</code> and <code>pqcKeyStatus</code> precompiles.
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Reports recorded on chain</CardTitle>
          <CardDescription>Every report FrankReports has accepted, from anyone, read from its events.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-h-96 overflow-y-auto overscroll-contain">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">#</TableHead>
                  <TableHead>Reporter → sender</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Text</TableHead>
                  <TableHead className="text-right">Block</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(s.chainReports ?? []).map((r) => {
                  const who = (a: string) => s.nameOf(a) ?? `${a.slice(0, 6)}…${a.slice(-4)}`;
                  return (
                    <TableRow key={r.tx}>
                      <TableCell className="num">{r.id}</TableCell>
                      <TableCell>
                        {who(r.reporter)} → {who(r.sender)}
                      </TableCell>
                      <TableCell>{r.kind === "sealed" ? `sealed to ${who(r.moderator ?? "")}` : "public"}</TableCell>
                      <TableCell className="max-w-80 whitespace-normal text-xs">{r.kind === "public" ? r.texts.map((t) => `“${t}”`).join(" ") : <span className="text-muted-foreground">sealed</span>}</TableCell>
                      <TableCell className="text-right">
                        <div className="num text-xs">{r.block.toLocaleString()}</div>
                        <TxLink hash={r.tx} />
                      </TableCell>
                    </TableRow>
                  );
                })}
                {s.chainReports !== null && s.chainReports.length === 0 && (
                  <TableRow>
                    <TableCell className="text-muted-foreground" colSpan={5}>
                      No reports on chain yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{k}</span>
      <span className="num truncate">{v}</span>
    </div>
  );
}
