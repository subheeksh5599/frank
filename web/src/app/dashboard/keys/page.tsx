"use client";

import { useState } from "react";
import { Button } from "@/components/console/ui/button";
import { Input } from "@/components/console/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/console/ui/card";
import { Badge } from "@/components/console/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/console/ui/table";
import { FieldLabel, Pick, TxLink, attemptAsync, blocksToTime, qor } from "@/components/console/bits";
import { useConsole } from "@/lib/console/store";
import { short } from "@/lib/frank/protocol";

function AccountState({ name }: { name: string }) {
  const s = useConsole();
  const v = s.accountViews[name];
  const working = s.busy[name];
  if (working) return <span className="text-xs text-muted-foreground">{working}…</span>;
  if (!v) return <span className="text-xs text-muted-foreground">reading the chain…</span>;
  return (
    <div className="flex flex-wrap gap-1">
      <Badge variant={v.uqor > 0n ? "secondary" : "outline"}>{qor(v.uqor)}</Badge>
      <Badge variant={v.pqc === "this key" ? "secondary" : v.pqc === "none" ? "outline" : "destructive"}>
        {v.pqc === "this key" ? "PQC key registered" : v.pqc === "none" ? "no PQC key" : "other PQC key"}
      </Badge>
      <Badge variant={v.kem === "this key" ? "secondary" : v.kem === "none" ? "outline" : "destructive"}>
        {v.kem === "this key" ? "KEM key published" : v.kem === "none" ? "no KEM key" : "other KEM key"}
      </Badge>
      <Badge variant={v.mailbox ? "secondary" : "outline"}>{v.mailbox ? "X25519 key published" : "no X25519 key"}</Badge>
      <Badge variant={v.window.live ? "secondary" : "outline"}>{v.window.live ? `window · ${v.window.remainingTxs} txs` : "no EVM window"}</Badge>
    </div>
  );
}

export default function KeysPage() {
  const s = useConsole();
  const [name, setName] = useState("");
  const [owner, setOwner] = useState("");
  const [blocks, setBlocks] = useState("600");
  const height = s.chain.height;
  const who = owner || s.identities[0]?.name || "";
  const ready = (n: string) => {
    const v = s.accountViews[n];
    return Boolean(v && v.pqc === "this key" && v.kem === "this key" && v.mailbox && v.window.live && v.window.remainingTxs > 0n);
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>New identity</CardTitle>
            <CardDescription>Makes a QoreChain testnet account in this browser: a secp256k1 key for the address and an ML-DSA-87 key the chain will hold in its PQC registry.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const made = await attemptAsync(
                  () => s.addIdentity(name),
                  () => ({ title: "Account made", description: name.trim().toLowerCase() }),
                );
                if (made !== undefined) setName("");
              }}
            >
              <Input aria-label="Identity name" onChange={(e) => setName(e.target.value)} placeholder="carol" value={name} />
              <Button type="submit">Make account</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Register an epoch key</CardTitle>
            <CardDescription>
              The account's registered long-term key signs a binding to a fresh key that expires at a block height. FrankEpochs checks it with <code>pqcKeyStatus</code> and <code>pqcVerify</code>.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-[1fr_120px_auto] sm:items-end">
            <div>
              <FieldLabel>Owner</FieldLabel>
              <Pick label="Owner" onChange={setOwner} options={s.identities.map((i) => i.name)} placeholder="No identities yet" value={who} />
            </div>
            <div>
              <FieldLabel>Lasts (blocks)</FieldLabel>
              <Input aria-label="Epoch length in blocks" inputMode="numeric" onChange={(e) => setBlocks(e.target.value)} value={blocks} />
            </div>
            <Button
              disabled={!who || height === null || Boolean(s.busy[who]) || !ready(who)}
              onClick={() =>
                void attemptAsync(
                  () => s.registerEpoch(who, Number(blocks)),
                  (e) => ({ title: `Epoch ${e.epochId} registered on chain`, description: `Reports accepted until block ${e.expiresAt.toLocaleString()}` }),
                )
              }
            >
              Register
            </Button>
            <div className="text-xs text-muted-foreground sm:col-span-3">
              {who && !ready(who) ? `${who} needs to be ready first (Get ready, below). ` : null}
              {Number(blocks) > 0 && s.chain.blockSeconds !== null ? `${Number(blocks).toLocaleString()} blocks is about ${blocksToTime(Number(blocks), s.chain.blockSeconds)} at the current block rate.` : null} Use a short
              one (say 20 blocks) to try the expiry and seed drill.
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Accounts</CardTitle>
            <div className="flex-1" />
            <Button
              disabled={s.identities.length === 0}
              onClick={() => {
                const blob = new Blob([s.exportBackup()], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `frank-console-backup-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              size="sm"
              variant="outline"
            >
              Back up keys
            </Button>
            <label className="inline-flex h-7 cursor-pointer items-center rounded-md border px-2.5 text-xs font-medium hover:bg-muted">
              Restore
              <input
                accept="application/json"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  await attemptAsync(
                    async () => s.importBackup(await f.text()),
                    (n) => ({ title: "Backup restored", description: `${n} account(s) added` }),
                  );
                }}
                type="file"
              />
            </label>
          </div>
          <CardDescription>
            On this testnet every Native transaction is signed with secp256k1 and ML-DSA-87, and EVM transactions need a window opened that way. “Get ready” funds the account from the Frank drip, registers its ML-DSA-87 key, publishes its
            ML-KEM-1024 key in the chain&apos;s KEM registry and its X25519 key on FrankMailbox so others can seal to it, and opens a window. Keys live only in this browser&apos;s storage, so back them up before clearing site data. They are testnet keys: never reuse them.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Account</TableHead>
                <TableHead>On chain</TableHead>
                <TableHead>ML-DSA-87 key</TableHead>
                <TableHead>ML-KEM-1024 key</TableHead>
                <TableHead className="text-right" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {s.identities.map((stored) => {
                const id = s.identity(stored.name);
                return (
                  <TableRow key={stored.name}>
                    <TableCell className="font-medium">{stored.name}</TableCell>
                    <TableCell className="num text-xs">
                      <div title={stored.evm}>{short(stored.evm.slice(2))}</div>
                      <div className="text-muted-foreground" title={stored.cosmos}>
                        {stored.cosmos.slice(0, 10)}…{stored.cosmos.slice(-6)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <AccountState name={stored.name} />
                    </TableCell>
                    <TableCell className="num text-xs">
                      {id ? short(id.signPub) : "…"} <span className="text-muted-foreground">· 2,592 B</span>
                    </TableCell>
                    <TableCell className="num text-xs">{id ? short(id.seal.mlkemPublicKey) : "…"}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        disabled={Boolean(s.busy[stored.name]) || ready(stored.name)}
                        onClick={() => void attemptAsync(() => s.prepare(stored.name), () => ({ title: `${stored.name} is ready`, description: "Keys registered, EVM window open." }))}
                        size="sm"
                        variant="outline"
                      >
                        {ready(stored.name) ? "Ready" : "Get ready"}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {s.identities.length === 0 && (
                <TableRow>
                  <TableCell className="text-muted-foreground" colSpan={6}>
                    No identities yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Epochs</CardTitle>
          <CardDescription>
            Registered on FrankEpochs. A seed can only be published after the epoch closes; once published, anyone could sign in that epoch, so old messages prove
            nothing. While this console is open it publishes each seed by itself within about half a minute of the epoch closing.
          </CardDescription>
          {s.dueSeeds().length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
              <span>
                {s.dueSeeds().length} closed epoch{s.dueSeeds().length === 1 ? "" : "s"} still {s.dueSeeds().length === 1 ? "has its" : "have their"} seed unpublished, so those messages stay verifiable off chain.
              </span>
              <Button
                onClick={() =>
                  void attemptAsync(async () => {
                    for (const e of s.dueSeeds()) await s.publishSeed(e.owner, e.epochId);
                  }, () => ({ title: "Seeds published on chain" }))
                }
                size="sm"
                variant="outline"
              >
                Publish now
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Owner</TableHead>
                <TableHead>Epoch</TableHead>
                <TableHead>Registered</TableHead>
                <TableHead>Closes at</TableHead>
                <TableHead>State</TableHead>
                <TableHead className="text-right">Seed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...s.epochs].reverse().map((e) => {
                const closed = height !== null && height > e.expiresAt;
                const left = height === null ? null : e.expiresAt - height;
                return (
                  <TableRow key={`${e.owner}-${e.epochId}`}>
                    <TableCell>{e.owner}</TableCell>
                    <TableCell className="num">{e.epochId}</TableCell>
                    <TableCell className="num text-xs">
                      <div>block {e.registeredAt.toLocaleString()}</div>
                      <TxLink hash={e.tx} />
                    </TableCell>
                    <TableCell className="num">{e.expiresAt.toLocaleString()}</TableCell>
                    <TableCell>
                      {e.published ? (
                        <Badge variant="destructive">seed published</Badge>
                      ) : closed ? (
                        <Badge variant="outline">closed</Badge>
                      ) : (
                        <Badge variant="secondary">
                          open · {left === null ? "" : s.chain.blockSeconds === null ? `${left.toLocaleString()} blocks left` : `${left.toLocaleString()} blocks (about ${blocksToTime(Math.max(0, left), s.chain.blockSeconds)})`}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {e.published ? (
                        e.seedTx ? <TxLink hash={e.seedTx} label={short(e.seed)} /> : <span className="num text-xs text-muted-foreground">{short(e.seed)}</span>
                      ) : (
                        <Button
                          disabled={!closed || Boolean(s.busy[e.owner])}
                          onClick={() => void attemptAsync(() => s.publishSeed(e.owner, e.epochId), () => ({ title: "Seed published on chain", description: `${e.owner}, epoch ${e.epochId}` }))}
                          size="sm"
                          variant="outline"
                        >
                          Publish seed
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {s.epochs.length === 0 && (
                <TableRow>
                  <TableCell className="text-muted-foreground" colSpan={6}>
                    No epochs yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
