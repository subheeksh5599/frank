"use client";

import { useState } from "react";
import { Button } from "@/components/console/ui/button";
import { Input } from "@/components/console/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/console/ui/card";
import { Badge } from "@/components/console/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/console/ui/table";
import { FieldLabel, Pick, attempt, blocksToTime } from "@/components/console/bits";
import { identity, useConsole } from "@/lib/console/store";
import { short } from "@/lib/lue/protocol";

export default function KeysPage() {
  const s = useConsole();
  const [name, setName] = useState("");
  const [owner, setOwner] = useState("");
  const [blocks, setBlocks] = useState("600");
  const height = s.chain.height;
  const who = owner || s.identities[0]?.name || "";

  return (
    <div className="mx-auto grid max-w-6xl gap-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>New identity</CardTitle>
            <CardDescription>Keys are generated in this browser and never leave it.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                attempt(
                  () => s.addIdentity(name),
                  () => ({ title: "Identity made", description: name.trim().toLowerCase() }),
                ) !== undefined && setName("");
              }}
            >
              <Input aria-label="Identity name" onChange={(e) => setName(e.target.value)} placeholder="carol" value={name} />
              <Button type="submit">Make keys</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Register an epoch key</CardTitle>
            <CardDescription>The long-term key signs a binding to a fresh key that expires at a block height.</CardDescription>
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
              disabled={!who || height === null}
              onClick={() =>
                attempt(
                  () => s.registerEpoch(who, Number(blocks)),
                  (e) => ({ title: `Epoch ${e.epochId} open`, description: `Reports accepted until block ${e.expiresAt.toLocaleString()}` }),
                )
              }
            >
              Register
            </Button>
            <div className="text-xs text-muted-foreground sm:col-span-3">
              {Number(blocks) > 0 && s.chain.blockSeconds !== null ? `${Number(blocks).toLocaleString()} blocks is about ${blocksToTime(Number(blocks), s.chain.blockSeconds)} at the current block rate.` : null} Use a short one (say 20 blocks) to try the expiry and seed drill.
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Identities</CardTitle>
          <CardDescription>Public parts only. Fingerprints are the first and last bytes of each key.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Id (SHA-256 of name)</TableHead>
                <TableHead>ML-DSA-87 public key</TableHead>
                <TableHead>ML-KEM-1024 key</TableHead>
                <TableHead>X25519 key</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {s.identities.map((stored) => {
                const id = identity(stored);
                return (
                  <TableRow key={stored.name}>
                    <TableCell className="font-medium">{stored.name}</TableCell>
                    <TableCell className="num text-xs">{short(id.id)}</TableCell>
                    <TableCell className="num text-xs">
                      {short(id.signPub)} <span className="text-muted-foreground">· {id.signPub.length.toLocaleString()} B</span>
                    </TableCell>
                    <TableCell className="num text-xs">
                      {short(id.seal.mlkemPublicKey)} <span className="text-muted-foreground">· {id.seal.mlkemPublicKey.length.toLocaleString()} B</span>
                    </TableCell>
                    <TableCell className="num text-xs">{short(id.seal.x25519PublicKey)}</TableCell>
                  </TableRow>
                );
              })}
              {s.identities.length === 0 && (
                <TableRow>
                  <TableCell className="text-muted-foreground" colSpan={5}>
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
          <CardDescription>An epoch's seed can only be published after it closes. Once published, anyone could sign in that epoch.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Owner</TableHead>
                <TableHead>Epoch</TableHead>
                <TableHead>Registered at</TableHead>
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
                    <TableCell className="num">{e.registeredAt.toLocaleString()}</TableCell>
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
                        <span className="num text-xs text-muted-foreground">{short(e.seed)}</span>
                      ) : (
                        <Button
                          disabled={!closed}
                          onClick={() => attempt(() => s.publishSeed(e.owner, e.epochId), () => ({ title: "Seed published", description: `${e.owner}, epoch ${e.epochId}` }))}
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
