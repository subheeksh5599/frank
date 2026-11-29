"use client";

import { useState } from "react";
import { Button } from "@/components/console/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/console/ui/card";
import { Badge } from "@/components/console/ui/badge";
import { FieldLabel, NeedsSetup, Pick, Verdict } from "@/components/console/bits";
import { useConsole } from "@/lib/console/store";

type Result = { ok: boolean; reason: string; texts: string[] };

export default function ModerationPage() {
  const s = useConsole();
  const names = s.identities.map((i) => i.name);
  const [me, setMe] = useState("");
  const [results, setResults] = useState<Record<string, Result>>({});
  const who = me || names.find((n) => s.reports.some((r) => r.moderator === n)) || names[0] || "";
  const mine = s.reports.filter((r) => r.ok && r.mode === "sealed" && r.moderator === who);

  return (
    <NeedsSetup>
      <div className="mx-auto grid max-w-4xl gap-4">
        <div className="flex items-end gap-3">
          <div className="w-56">
            <FieldLabel>Moderating as</FieldLabel>
            <Pick label="Moderating as" onChange={setMe} options={names} value={who} />
          </div>
          <div className="pb-2 text-xs text-muted-foreground">Sealed reports open only with the moderator's keys. Opening re-runs every check at the block the report landed in.</div>
        </div>
        {mine.length === 0 && <div className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">No sealed reports addressed to {who}.</div>}
        {mine.map((r) => {
          const res = results[r.id];
          return (
            <Card key={r.id} size="sm">
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-sm">
                    {r.reporter} reported {r.sender}
                  </CardTitle>
                  <Badge variant="secondary">{r.items.length} message{r.items.length === 1 ? "" : "s"}</Badge>
                  <span className="num ml-auto text-xs text-muted-foreground">block {r.block.toLocaleString()}</span>
                </div>
                <CardDescription className="num text-xs">sealed report · {(r.sealed ?? "").length / 2} bytes</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3">
                {!res && (
                  <Button className="w-fit" onClick={() => {
                      const out = s.moderate(r, who);
                      setResults((x) => ({ ...x, [r.id]: out }));
                    }} variant="outline">
                    Open and re-check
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
