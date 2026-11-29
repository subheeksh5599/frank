import type { ReactNode } from "react";
import { SiteHeader } from "@/components/header/SiteHeader";
import { Scrollbar } from "@/components/scrollbar/Scrollbar";
import "@/styles/base.css";
import "@/styles/buttons.css";
import "@/styles/header.css";
import "@/styles/home.css";
import "@/styles/pages.css";
import "@/styles/tokens.css";

/** The landing: its own stylesheet bundle, header and scrollbar. */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="text-neutral-loud bg-white">
      <SiteHeader />
      {children}
      <Scrollbar />
    </div>
  );
}
