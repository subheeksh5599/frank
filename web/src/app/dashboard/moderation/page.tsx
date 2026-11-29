"use client";

import { useState } from "react";
import { Button } from "@/components/console/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/console/ui/card";
import { Badge } from "@/components/console/ui/badge";
import { FieldLabel, NeedsSetup, Pick, TxLink, Verdict } from "@/components/console/bits";
import { useConsole } from "@/lib/console/store";

type Result = { ok: boolean; reason: string; texts: string[] };

export default function ModerationPage() {
  const s = useConsole();
  const names = s.identities.map((i) => i.name);
  const [me, setMe] = useState("");
  const [results, setResults] = useState<Record<string, Result>>({});
  const [opening, setOpening] = useState<string | null>(null);
  const addressOf = (n: string) => s.identities.find((i) => i.name === n)?.evm.toLowerCase() ?? "";
  const sealedTo = (n: string) => (s.chainReports ?? []).filter((r) => r.kind === "sealed" && r.moderator === addressOf(n));
  const who = me || names.find((n) => sealedTo(n).length > 0) || names.find((n) => n === "moderator") || names[0] || "";
  const mine = sealedTo(who);
  const label = (addr: string) => s.nameOf(addr) ?? `${addr.slice(0, 8)}…${addr.slice(-4)}`;

  return (
    <NeedsSetup>
      <div className="mx-auto grid max-w-4xl gap-4">
        <div className="flex items-end gap-3">
          <div className="w-56">
            <FieldLabel>Moderating as</FieldLabel>
            <Pick label="Moderating as" onChange={setMe} options={names} value={who} />
          </div>
          <div className="pb-2 text-xs text-muted-foreground">
            Sealed reports addressed to {who}, read from FrankReports events on the testnet. They open only with {who}&apos;s keys; opening checks each commitment against the posts in the report&apos;s transaction.
          </div>
        </div>
        {s.chainReports === null && <div className="text-sm text-muted-foreground">Reading reports from the chain…</div>}
        {s.chainReports !== null && mine.length === 0 && <div className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">No sealed reports addressed to {who} on chain.</div>}
        {mine.map((r) => {
          const key = r.tx;
          const res = results[key];
          return (
            <Card key={key} size="sm">
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-sm">
                    {label(r.reporter)} reported {label(r.sender)}
                  </CardTitle>
                  <Badge variant="secondary">report #{r.id}</Badge>
                  <Badge variant="outline">epoch {r.epochId}</Badge>
                  <span className="num ml-auto text-xs text-muted-foreground">block {r.block.toLocaleString()}</span>
                </div>
                <CardDescription className="flex items-center gap-2 text-xs">
                  <span className="num">sealed report · {((r.sealedBlob?.length ?? 2) - 2) / 2} bytes</span>
                  <TxLink hash={r.tx} />
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3">
                {!res && (
                  <Button
                    className="w-fit"
                    disabled={opening === key}
                    onClick={async () => {
                      setOpening(key);
                      const out = await s.moderate(r, who);
                      setResults((x) => ({ ...x, [key]: out }));
                      setOpening(null);
                    }}
                    variant="outline"
                  >
                    {opening === key ? "Opening…" : "Open and check"}
                  </Button>
                )}
                {res && (
                  <>
                    {res.texts.map((t, i) => (
                      <div className="rounded-lg border p-3" key={i}>
                        <div className="mb-1 text-xs text-muted-foreground">Message {i + 1}</div>
                        <div className="font-serif text-lg">{t}</div>
                      </div>
                    ))}
                    <Verdict ok={res.ok}>{res.reason}</Verdict>
                  </>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </NeedsSetup>
  );
}
