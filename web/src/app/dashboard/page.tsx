"use client";

import { useMemo } from "react";
import { Button } from "@/components/console/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/console/ui/card";
import { Badge } from "@/components/console/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/console/ui/table";
import { toast } from "@/components/console/ui/toast";
import { blocksToTime } from "@/components/console/bits";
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

export default function OverviewPage() {
  const s = useConsole();
  const height = s.chain.height;
  const openEpochs = useMemo(() => s.epochs.filter((e) => height !== null && e.expiresAt >= height && !e.published).length, [s.epochs, height]);
  const verified = s.reports.filter((r) => r.ok).length;

  const quickStart = async () => {
    try {
      await s.quickStart();
      toast.add({ title: "Ready", description: "Alice, Bob and a moderator have keys, and Alice has an open epoch.", type: "success" });
    } catch (error) {
      toast.add({ title: "Refused", description: error instanceof Error ? error.message : String(error), type: "error" });
    }
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void quickStart()}>Set up Alice, Bob and a moderator</Button>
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
        <Stat label="Identities in this browser" value={String(s.identities.length)} sub="ML-DSA-87 + ML-KEM-1024 + X25519" />
        <Stat label="Open epochs" value={String(openEpochs)} sub={`${s.epochs.filter((e) => e.published).length} seeds published`} />
        <Stat label="Reports" value={`${verified} / ${s.reports.length}`} sub="verified / filed" />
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
                        <TableCell className="whitespace-normal text-sm">{entry.text}</TableCell>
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
            <CardDescription>Read live from the QoreChain testnet REST API every 6 s.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <Row k="Chain id" v={s.chain.chainId ?? "—"} />
            <Row k="Latest block" v={height === null ? "—" : height.toLocaleString()} />
            <Row k="Block time" v={s.chain.time ? new Date(s.chain.time).toLocaleTimeString() : "—"} />
            <Row k="Signature mode" v={s.chain.pqc ? `hybrid ${s.chain.pqc.hybrid}` : "—"} />
            <Row k="Default PQ signature" v={s.chain.pqc?.algo ?? "—"} />
            <Row k="600-block epoch lasts" v={s.chain.blockSeconds === null ? "measuring" : blocksToTime(600, s.chain.blockSeconds)} />
            {s.chain.error && <div className="text-xs text-destructive">{s.chain.error}</div>}
            <div className="mt-2 text-xs text-muted-foreground">
              The report window is enforced against this height. The epochs and reports contracts are not deployed yet, so verdicts here are computed in your browser by the same checks they will run.
            </div>
          </CardContent>
        </Card>
      </div>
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
