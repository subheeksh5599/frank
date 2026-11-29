import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { REPO_URL, SITE_DESCRIPTION, SITE_TITLE } from "@/lib/content";

export const metadata: Metadata = {
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: "Frank",
  appleWebApp: { title: "Frank" },
  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/favicon-96x96.png", sizes: "96x96", type: "image/png" },
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/favicon.ico",
    apple: { url: "/apple-touch-icon.png", sizes: "180x180" },
  },
  openGraph: { title: SITE_TITLE, description: SITE_DESCRIPTION, siteName: "Frank", locale: "en_US", type: "website" },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

const STRUCTURED_DATA = JSON.stringify([
  { "@context": "https://schema.org", "@type": "Organization", name: "Frank", url: REPO_URL },
  { "@context": "https://schema.org", "@type": "WebSite", name: "Frank", url: REPO_URL },
]);

/** Bare root: the landing (`app/(site)`) and the console (`app/dashboard`) each bring their own styles. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html data-scroll-behavior="smooth" lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased overflow-x-clip">
        {children}
        <script dangerouslySetInnerHTML={{ __html: STRUCTURED_DATA }} type="application/ld+json" />
      </body>
    </html>
  );
}
