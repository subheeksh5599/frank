"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/console/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/console/ui/card";
import { Badge } from "@/components/console/ui/badge";
import { FieldLabel, NeedsSetup, Pick, TxLink, Verdict } from "@/components/console/bits";
import { useConsole } from "@/lib/console/store";

export default function InboxPage() {
  const s = useConsole();
  const names = s.identities.map((i) => i.name);
  const [me, setMe] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const who = me || names.find((n) => s.messages.some((m) => m.to === n)) || names[0] || "";
  const received = s.inboxes[who];

  useEffect(() => {
    if (!who) return;
    let live = true;
    const load = async () => {
      setLoading(true);
      try {
        await s.loadInbox(who);
        if (live) setError(null);
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (live) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 12_000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who]);

  return (
    <NeedsSetup>
      <div className="mx-auto grid max-w-4xl gap-4">
        <div className="flex items-end gap-3">
          <div className="w-56">
            <FieldLabel>Reading as</FieldLabel>
            <Pick label="Reading as" onChange={setMe} options={names} value={who} />
          </div>
          <div className="flex-1 pb-2 text-xs text-muted-foreground">
            Read from FrankMailbox on the testnet. Each delivery is opened with {who}&apos;s ML-KEM-1024 + X25519 keys, then the franked message inside is opened and its commitment and signature are checked before
            anything is shown.
          </div>
          <Button disabled={loading} onClick={() => void s.loadInbox(who)} size="sm" variant="outline">
            {loading ? "Reading…" : "Refresh"}
          </Button>
        </div>
        {error && <Verdict ok={false}>{error}</Verdict>}
        {received === undefined && <div className="text-sm text-muted-foreground">Reading {who}&apos;s deliveries from the chain…</div>}
        {received?.length === 0 && <div className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">Nothing delivered to {who} on chain yet.</div>}
        {received?.map((r, i) => (
          <Card key={r.tx} size="sm">
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle className="text-sm">From {r.from}</CardTitle>
                <Badge variant="outline">#{i + 1}</Badge>
                {r.post && <Badge variant="secondary">epoch {r.post.epochId}</Badge>}
                <span className="num ml-auto text-xs text-muted-foreground">block {r.block.toLocaleString()}</span>
              </div>
              <CardDescription className="text-xs">
                <TxLink hash={r.tx} label="delivery transaction" />
              </CardDescription>
            </CardHeader>
            <CardContent>
              {r.result.ok ? (
                <div className="grid gap-2">
                  <div className="font-serif text-xl">{r.result.text}</div>
                  <Verdict ok>Delivered on chain, opened, commitment matches, signed by {r.from}&apos;s bound epoch key.</Verdict>
                </div>
              ) : (
                <Verdict ok={false}>Not shown: {r.result.reason}</Verdict>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </NeedsSetup>
  );
}
