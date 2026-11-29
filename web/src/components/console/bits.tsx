"use client";

import type { ReactNode } from "react";
import { toast } from "@/components/console/ui/toast";
import { useConsole } from "@/lib/console/store";
import { cn } from "@/components/console/cn";

/** A styled native select; options are plain strings or value/label pairs. */
export function Pick({
  value,
  onChange,
  options,
  placeholder,
  className,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  options: (string | { value: string; label: string })[];
  placeholder?: string;
  className?: string;
  label: string;
}) {
  return (
    <select
      aria-label={label}
      className={cn(
        "h-9 w-full rounded-lg border border-input bg-input/30 px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
      onChange={(e) => onChange(e.target.value)}
      value={value}
    >
      {placeholder !== undefined && (
        <option disabled value="">
          {placeholder}
        </option>
      )}
      {options.map((o) => {
        const v = typeof o === "string" ? o : o.value;
        return (
          <option key={v} value={v}>
            {typeof o === "string" ? o : o.label}
          </option>
        );
      })}
    </select>
  );
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <div className="mb-1.5 text-xs text-muted-foreground">{children}</div>;
}

/** Runs an action and turns a thrown error into a toast instead of a crash. */
export function attempt<T>(fn: () => T, success?: (value: T) => { title: string; description?: string } | null): T | undefined {
  try {
    const value = fn();
    const msg = success?.(value);
    if (msg) toast.add({ title: msg.title, description: msg.description, type: "success" });
    return value;
  } catch (error) {
    toast.add({ title: "Refused", description: error instanceof Error ? error.message : String(error), type: "error" });
    return undefined;
  }
}

export function Verdict({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <div className={cn("rounded-lg border px-3 py-2 text-sm", ok ? "border-success/30 bg-success/10 text-success" : "border-destructive/30 bg-destructive/10 text-destructive")}>
      {children}
    </div>
  );
}

/** Shown on a page until this browser has made its first identities. */
export function NeedsSetup({ children }: { children: ReactNode }) {
  const ready = useConsole((s) => s.hydrated);
  const count = useConsole((s) => s.identities.length);
  if (!ready) return <div className="text-sm text-muted-foreground">Loading this browser's keys…</div>;
  if (count < 2)
    return (
      <div className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
        You need at least two identities. Go to{" "}
        <a className="text-primary underline underline-offset-2" href="/dashboard">
          Overview
        </a>{" "}
        and press “Set up Alice, Bob and a moderator”, or make your own on{" "}
        <a className="text-primary underline underline-offset-2" href="/dashboard/keys">
          Keys
        </a>
        .
      </div>
    );
  return <>{children}</>;
}

export const blocksToTime = (blocks: number, secs: number | null): string => {
  if (secs === null) return `${blocks.toLocaleString()} blocks`;
  const s = blocks * secs;
  if (s < 90) return `${Math.round(s)} s`;
  if (s < 5400) return `${Math.round(s / 60)} min`;
  return `${(s / 3600).toFixed(1)} h`;
};

/** Like `attempt`, for actions that talk to the chain. */
export async function attemptAsync<T>(fn: () => Promise<T>, success?: (value: T) => { title: string; description?: string } | null): Promise<T | undefined> {
  try {
    const value = await fn();
    const msg = success?.(value);
    if (msg) toast.add({ title: msg.title, description: msg.description, type: "success" });
    return value;
  } catch (error) {
    toast.add({ title: "Refused", description: error instanceof Error ? error.message : String(error), type: "error" });
    return undefined;
  }
}

const EXPLORER = "https://dashboard.qorechain.io/explorer";

/** A transaction hash, linked to the QoreChain explorer (switch it to Testnet). */
export function TxLink({ hash, label }: { hash: string; label?: string }) {
  const h = hash.startsWith("0x") ? hash : hash.toUpperCase();
  return (
    <a className="num text-xs text-primary underline-offset-2 hover:underline" href={`${EXPLORER}/tx/${h}`} rel="noreferrer" target="_blank" title={h}>
      {label ?? `${h.slice(0, 8)}…${h.slice(-6)}`}
    </a>
  );
}

export const qor = (uqor: bigint): string => `${(Number(uqor) / 1e6).toLocaleString(undefined, { maximumFractionDigits: 2 })} QOR`;
