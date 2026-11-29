"use client";

import { useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/console/ui/card";
import { Badge } from "@/components/console/ui/badge";
import { FieldLabel, NeedsSetup, Pick, Verdict } from "@/components/console/bits";
import { useConsole } from "@/lib/console/store";

export default function InboxPage() {
  const s = useConsole();
  const names = s.identities.map((i) => i.name);
  const [me, setMe] = useState("");
  const who = me || names.find((n) => s.messages.some((m) => m.to === n)) || names[0] || "";
  const received = s.messages.filter((m) => m.to === who);
  const opened = useMemo(() => received.map((m) => ({ m, result: s.openMessage(m) })), [received, s]);

  return (
    <NeedsSetup>
      <div className="mx-auto grid max-w-4xl gap-4">
        <div className="flex items-end gap-3">
          <div className="w-56">
            <FieldLabel>Reading as</FieldLabel>
            <Pick label="Reading as" onChange={setMe} options={names} value={who} />
          </div>
          <div className="pb-2 text-xs text-muted-foreground">Each envelope is opened with {who}'s ML-KEM-1024 + X25519 keys, then the commitment and signature are checked before anything is shown.</div>
        </div>
        {opened.length === 0 && <div className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">No messages for {who} yet.</div>}
        {opened.map(({ m, result }, i) => (
          <Card key={m.id} size="sm">
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle className="text-sm">From {m.from}</CardTitle>
                <Badge variant="outline">#{i + 1}</Badge>
                <Badge variant="secondary">epoch {m.post.epochId}</Badge>
                <span className="num ml-auto text-xs text-muted-foreground">block {m.sentAt.toLocaleString()}</span>
              </div>
              <CardDescription className="num text-xs">id {m.id}</CardDescription>
            </CardHeader>
            <CardContent>
              {result.ok ? (
                <div className="grid gap-2">
                  <div className="font-serif text-xl">{result.text}</div>
                  <Verdict ok>Opened, commitment matches, signed by {m.from}'s bound epoch key.</Verdict>
                </div>
              ) : (
                <Verdict ok={false}>Not shown: {result.reason}</Verdict>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </NeedsSetup>
  );
}
