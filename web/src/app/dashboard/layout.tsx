import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ConsoleShell } from "@/components/console/Shell";
import "./console.css";

export const metadata: Metadata = { title: "Frank console" };

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="dark min-h-svh bg-background text-foreground font-sans antialiased">
      <ConsoleShell>{children}</ConsoleShell>
    </div>
  );
}
