"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/console/ui/button";
import { Input } from "@/components/console/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/console/ui/card";
import { Badge } from "@/components/console/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/console/ui/table";
import { FieldLabel, NeedsSetup, Pick, TxLink, Verdict, attemptAsync } from "@/components/console/bits";
import { TAMPERS, useConsole, type ReportMode, type StoredReport, type Tamper } from "@/lib/console/store";

export default function ReportPage() {
  const s = useConsole();
  const names = s.identities.map((i) => i.name);
  const [reporter, setReporter] = useState("");
  const [sender, setSender] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [mode, setMode] = useState<ReportMode>("sealed");
  const [moderator, setModerator] = useState("");
  const [tamper, setTamper] = useState<Tamper>("none");
  const [forgedText, setForgedText] = useState("");
  const [last, setLast] = useState<StoredReport | null>(null);
  const [publishOk, setPublishOk] = useState(false);

  const me = reporter || names.find((n) => s.messages.some((m) => m.to === n)) || names[0] || "";
  // What the reporter can report is what reached them on chain, exactly as delivered.
  const inbox = s.inboxes[me];
  useEffect(() => {
    if (me) void s.loadInbox(me).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);
  const received = useMemo(() => (inbox ? s.reportable(me) : []), [inbox, me, s]);
  const senders = [...new Set(received.map((m) => m.from))];
  const from = sender && senders.includes(sender) ? sender : (senders[0] ?? "");
  const thread = useMemo(() => received.filter((m) => m.from === from), [received, from]);
  const mods = names.filter((n) => n !== me && n !== from);
  const mod = moderator && mods.includes(moderator) ? moderator : (mods.find((n) => n === "moderator") ?? mods[0] ?? "");
  const chosen = thread.filter((m) => picked.includes(m.id)).map((m) => m.id);
  const hint = TAMPERS.find((t) => t.value === tamper)?.hint;

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <NeedsSetup>
      <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[1fr_380px]">
        <div className="grid h-fit gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Messages to report</CardTitle>
              <CardDescription>Pick consecutive messages from one sender. They are submitted in the order shown.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Reporter (recipient)</FieldLabel>
                  <Pick
                    label="Reporter"
                    onChange={(v) => {
                      setReporter(v);
                      setPicked([]);
                    }}
                    options={names}
                    value={me}
                  />
                </div>
                <div>
                  <FieldLabel>Sender</FieldLabel>
                  <Pick
                    label="Sender"
                    onChange={(v) => {
                      setSender(v);
                      setPicked([]);
                    }}
                    options={senders}
                    placeholder="No messages received"
                    value={from}
                  />
                </div>
              </div>
              <div className="max-h-80 overflow-y-auto overscroll-contain rounded-lg border">
                {inbox === undefined && <div className="p-4 text-sm text-muted-foreground">Reading {me}&apos;s deliveries from the chain…</div>}
                {inbox !== undefined && thread.length === 0 && <div className="p-4 text-sm text-muted-foreground">{me} has no messages delivered on chain{from ? ` from ${from}` : ""}.</div>}
                {thread.map((m, i) => {
                  const opened = s.openMessage(m);
                  return (
                    <label className="flex cursor-pointer items-start gap-3 border-b p-3 last:border-b-0 hover:bg-muted/40" key={m.id}>
                      <input checked={picked.includes(m.id)} className="mt-1 accent-[var(--primary)]" onChange={() => toggle(m.id)} type="checkbox" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span>#{i + 1}</span>
                          <span className="num">block {m.sentAt.toLocaleString()}</span>
                          <span>epoch {m.post.epochId}</span>
                        </div>
                        {opened.ok ? <div className="truncate">{opened.text}</div> : <div className="text-sm text-destructive">Does not open: {opened.reason}</div>}
                      </div>
                    </label>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Reports filed</CardTitle>
              <CardDescription>Every verdict is FrankReports' own, on the live testnet. Accepted reports are mined; a refusal is the contract's revert from an eth_call, so it costs nothing.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="max-h-96 overflow-y-auto overscroll-contain">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Verdict</TableHead>
                      <TableHead>Reporter → sender</TableHead>
                      <TableHead>Kind</TableHead>
                      <TableHead>Attempt</TableHead>
                      <TableHead className="text-right">Block</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {s.reports.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="max-w-72 whitespace-normal">
                          <Badge variant={r.ok ? "secondary" : "destructive"}>{r.ok ? "recorded on chain" : "refused by the contract"}</Badge>
                          <div className="mt-1 text-xs text-muted-foreground">{r.reason}</div>
                          {r.chainError && <div className="num mt-0.5 text-[11px] text-muted-foreground">{r.chainError}</div>}
                          {r.tx && (
                            <div className="mt-0.5">
                              <TxLink hash={r.tx} /> <span className="num text-[11px] text-muted-foreground">· {r.gasUsed?.toLocaleString()} gas</span>
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          {r.reporter} → {r.sender}
                        </TableCell>
                        <TableCell>{r.mode === "sealed" ? `sealed to ${r.moderator}` : "public"}</TableCell>
                        <TableCell className="text-xs">{TAMPERS.find((t) => t.value === r.tamper)?.label}</TableCell>
                        <TableCell className="num text-right text-xs">{r.block.toLocaleString()}</TableCell>
                      </TableRow>
                    ))}
                    {s.reports.length === 0 && (
                      <TableRow>
                        <TableCell className="text-muted-foreground" colSpan={5}>
                          No reports yet.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit lg:sticky lg:top-4">
          <CardHeader>
            <CardTitle>File the report</CardTitle>
            <CardDescription>{chosen.length} message{chosen.length === 1 ? "" : "s"} selected</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div>
              <FieldLabel>Mode</FieldLabel>
              <Pick
                label="Mode"
                onChange={(v) => setMode(v as ReportMode)}
                options={[
                  { value: "sealed", label: "Sealed to a moderator" },
                  { value: "public", label: "Public (text goes on chain)" },
                ]}
                value={mode}
              />
            </div>
            {mode === "public" && (
              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
                <div>
                  A public report writes the texts into a chain event for good. While {from || "the sender"}&apos;s epoch is open, anyone can check them
                  against {from || "the sender"}&apos;s key, not only a moderator. The seed published after expiry makes old messages deniable; it does not
                  remove this record.
                </div>
                <label className="mt-2 flex items-center gap-2">
                  <input checked={publishOk} onChange={(e) => setPublishOk(e.target.checked)} type="checkbox" />
                  Publish these texts permanently
                </label>
              </div>
            )}
            {mode === "sealed" && (
              <div>
                <FieldLabel>Moderator</FieldLabel>
                <Pick label="Moderator" onChange={setModerator} options={mods} placeholder="Make a third identity" value={mod} />
              </div>
            )}
            <div>
              <FieldLabel>What you submit</FieldLabel>
              <Pick label="What you submit" onChange={(v) => setTamper(v as Tamper)} options={TAMPERS.map((t) => ({ value: t.value, label: t.label }))} value={tamper} />
              <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
            </div>
            {tamper === "forged" && <Input aria-label="Forged text" onChange={(e) => setForgedText(e.target.value)} placeholder={`${from || "alice"} never wrote this.`} value={forgedText} />}
            <Button
              disabled={s.chain.height === null || Boolean(s.busy[me]) || (mode === "public" && !publishOk) || (tamper !== "forged" && chosen.length === 0)}
              onClick={async () => {
                setLast(null);
                const r = await attemptAsync(() => s.report({ reporter: me, messageIds: chosen, mode, moderator: mode === "sealed" ? mod || null : null, tamper, forgedText }));
                if (r) setLast(r);
              }}
            >
              {s.busy[me] ? "Asking the chain…" : "Submit report"}
            </Button>
            {last && (
              <Verdict ok={last.ok}>
                {last.ok ? `Recorded: ${last.reason}.` : `Refused by FrankReports: ${last.reason}.`}
                {last.tx && (
                  <div className="mt-1">
                    <TxLink hash={last.tx} label="View the transaction" />
                  </div>
                )}
              </Verdict>
            )}
            <div className="text-xs text-muted-foreground">The report is first run against the deployed contract. If it passes, {me || "the reporter"} signs and sends it; if not, you see the contract's refusal.</div>
          </CardContent>
        </Card>
      </div>
    </NeedsSetup>
  );
}
