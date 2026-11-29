"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ArrowLeft, FileWarning, Inbox, KeyRound, LayoutGrid, PenLine, ShieldCheck } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/console/ui/sidebar";
import { Separator } from "@/components/console/ui/separator";
import { Toaster } from "@/components/console/ui/toast";
import { Badge } from "@/components/console/ui/badge";
import { useConsole } from "@/lib/console/store";

const CRESCENT = "M39.557 30.854A17 17 0 1 1 22.562 7.061A14.62 14.62 0 1 0 39.557 30.854Z";

export const NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutGrid, hint: "Live testnet height and what this browser holds" },
  { href: "/dashboard/keys", label: "Keys", icon: KeyRound, hint: "Identities, epoch keys, published seeds" },
  { href: "/dashboard/compose", label: "Compose", icon: PenLine, hint: "Seal and sign a message" },
  { href: "/dashboard/inbox", label: "Inbox", icon: Inbox, hint: "Open and check what was sent to you" },
  { href: "/dashboard/report", label: "Report", icon: FileWarning, hint: "Report messages, honestly or not, and see the verdict" },
  { href: "/dashboard/moderation", label: "Moderation", icon: ShieldCheck, hint: "Open sealed reports addressed to you" },
] as const;

function ChainBadge() {
  const chain = useConsole((s) => s.chain);
  if (chain.error && chain.height === null) return <Badge variant="destructive">Testnet unreachable</Badge>;
  if (chain.height === null) return <Badge variant="outline">Reading block height…</Badge>;
  return (
    <Badge className="gap-1.5" variant="outline">
      <span className="size-1.5 rounded-full bg-success" />
      <span className="num hidden sm:inline">{chain.chainId}</span>
      <span className="text-muted-foreground">block</span>
      <span className="num">{chain.height.toLocaleString()}</span>
    </Badge>
  );
}

export function ConsoleShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const hydrate = useConsole((s) => s.hydrate);
  const refreshChain = useConsole((s) => s.refreshChain);

  const refreshAccounts = useConsole((s) => s.refreshAccounts);
  const refreshReports = useConsole((s) => s.refreshReports);
  const publishDueSeeds = useConsole((s) => s.publishDueSeeds);

  useEffect(() => {
    void hydrate();
    void refreshChain();
    void refreshReports();
    let tick = 0;
    const timer = window.setInterval(() => {
      void refreshChain();
      if (++tick % 3 === 0) {
        void refreshAccounts();
        void refreshReports();
        // Deniability after expiry needs the seed on chain, so publish it as soon as an epoch closes.
        void publishDueSeeds();
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [hydrate, refreshChain, refreshAccounts, refreshReports, publishDueSeeds]);

  const current = NAV.find((n) => (n.href === "/dashboard" ? pathname === "/dashboard" || pathname === "/dashboard/" : pathname.startsWith(n.href)));

  return (
    <Toaster>
      <SidebarProvider>
        <Sidebar collapsible="icon" variant="inset">
          <SidebarHeader>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton render={<a aria-label="Frank home page" href="/" />} size="lg">
                  <svg className="size-8 shrink-0" fill="none" viewBox="0 0 48 48">
                    <path d={CRESCENT} fill="currentColor" fillOpacity="0.85" />
                  </svg>
                  <div className="grid leading-tight">
                    <span className="font-serif text-lg">Frank</span>
                    <span className="text-xs text-muted-foreground">Proof for sealed messages</span>
                  </div>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  {NAV.map((item) => (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton isActive={current?.href === item.href} render={<Link href={item.href} />} tooltip={item.label}>
                        <item.icon />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton render={<a href="/" />} tooltip="Back to site">
                  <ArrowLeft />
                  <span>Back to site</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset>
          <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4">
            <SidebarTrigger className="-ml-1" />
            <Separator className="h-4" orientation="vertical" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{current?.label ?? "Console"}</div>
              <div className="hidden truncate text-xs text-muted-foreground sm:block">{current?.hint}</div>
            </div>
            <Badge className="hidden md:inline-flex" variant="secondary">
              Keys in this browser · contracts live on testnet
            </Badge>
            <ChainBadge />
          </header>
          <main className="flex-1 p-4 md:p-6">{children}</main>
        </SidebarInset>
      </SidebarProvider>
    </Toaster>
  );
}
