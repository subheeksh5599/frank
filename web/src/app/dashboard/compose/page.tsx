"use client";

import { useState } from "react";
import { Button } from "@/components/console/ui/button";
import { Textarea } from "@/components/console/ui/textarea";
import { Switch } from "@/components/console/ui/switch";
import { Input } from "@/components/console/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/console/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/console/ui/table";
import { Badge } from "@/components/console/ui/badge";
import { FieldLabel, NeedsSetup, Pick, TxLink, attemptAsync } from "@/components/console/bits";
import { useConsole } from "@/lib/console/store";
import { fromHex, short } from "@/lib/frank/protocol";

export default function ComposePage() {
  const s = useConsole();
  const names = s.identities.map((i) => i.name);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [dishonest, setDishonest] = useState(false);
  const [sealedText, setSealedText] = useState("Something else entirely.");
  const sender = from || names[0] || "";
  const recipient = to || names.find((n) => n !== sender) || "";
  const sent = s.messages.filter((m) => m.from === sender).slice().reverse();

  return (
    <NeedsSetup>
      <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[420px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Seal and sign</CardTitle>
            <CardDescription>Hybrid QoreSeal envelope, SHA-256 commitment, ML-DSA-87 signature by the sender's open epoch key.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel>From</FieldLabel>
                <Pick label="From" onChange={setFrom} options={names} value={sender} />
              </div>
              <div>
                <FieldLabel>To</FieldLabel>
                <Pick label="To" onChange={setTo} options={names.filter((n) => n !== sender)} value={recipient} />
              </div>
            </div>
            <div>
              <FieldLabel>Message</FieldLabel>
              <Textarea aria-label="Message" onChange={(e) => setText(e.target.value)} placeholder="Pay me by Friday." rows={4} value={text} />
            </div>
            <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
              <span>
                Dishonest sender
                <span className="block text-xs text-muted-foreground">Commit to the text above but seal a different one. The recipient's browser should refuse to show it.</span>
              </span>
              <Switch checked={dishonest} onCheckedChange={setDishonest} />
            </label>
            {dishonest && <Input aria-label="Text actually sealed" onChange={(e) => setSealedText(e.target.value)} value={sealedText} />}
            <Button
              disabled={!sender || !recipient || !text.trim() || sending}
              onClick={async () => {
                setSending(true);
                const m = await attemptAsync(
                  () => s.send({ from: sender, to: recipient, text, ...(dishonest ? { dishonestText: sealedText } : {}) }),
                  (m) => ({ title: "Sealed and signed", description: `${m.from} → ${m.to}, ${fromHex(m.post.envelope).length.toLocaleString()} byte envelope, posted on FrankMailbox for ${m.to}` }),
                );
                setSending(false);
                if (m) setText("");
              }}
            >
              {sending ? "Sealing and posting…" : "Send"}
            </Button>
            <div className="text-xs text-muted-foreground">
              Before sealing, the browser reads {recipient || "the recipient"}&apos;s ML-KEM-1024 key from the chain&apos;s KEM registry and X25519 key from FrankMailbox, then {sender || "the sender"} posts the sealed message on chain.
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sent by {sender || "…"}</CardTitle>
            <CardDescription>Each one is posted to FrankMailbox sealed to the recipient. The chain sees who wrote to whom and ciphertext; the commitment and signature are inside the seal.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="max-h-[32rem] overflow-y-auto overscroll-contain">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>To</TableHead>
                    <TableHead>Envelope</TableHead>
                    <TableHead>Commitment</TableHead>
                    <TableHead>Follows</TableHead>
                    <TableHead>Epoch</TableHead>
                    <TableHead className="text-right">Delivered</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sent.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell>
                        {m.to} {m.dishonest && <Badge variant="destructive">dishonest</Badge>}
                      </TableCell>
                      <TableCell className="num text-xs">
                        {short(m.post.envelope.slice(0, 64))} · {(m.post.envelope.length / 2).toLocaleString()} B
                      </TableCell>
                      <TableCell className="num text-xs">{short(m.post.C)}</TableCell>
                      <TableCell className="num text-xs">{/^0+$/.test(m.post.prevHash) ? "start" : short(m.post.prevHash)}</TableCell>
                      <TableCell className="num">{m.post.epochId}</TableCell>
                      <TableCell className="num text-right text-xs">
                        <div>{m.sentAt.toLocaleString()}</div>
                        {m.tx && <TxLink hash={m.tx} />}
                      </TableCell>
                    </TableRow>
                  ))}
                  {sent.length === 0 && (
                    <TableRow>
                      <TableCell className="text-muted-foreground" colSpan={6}>
                        Nothing sent yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </NeedsSetup>
  );
}
