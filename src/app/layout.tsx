import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";

import { RAIL_SCRIPT } from "@/lib/rail";
import { THEME_COLOR, THEME_SCRIPT } from "@/lib/theme";
import { TRIPS_VIEW_SCRIPT } from "@/lib/trips-view";

import "./globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Travel Planner", template: "%s · Travel Planner" },
  description: "Tell it about your trip. Get a day-by-day plan with real places on a map.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The inline script sets data-theme before first paint (saved choice, else the system's),
    // so the attribute may differ from what was rendered: hence suppressHydrationWarning. It also
    // sets data-rail when the side rail was left collapsed.
    <html lang="en" data-theme="light" className={figtree.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT + ";" + RAIL_SCRIPT + ";" + TRIPS_VIEW_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-canvas font-sans text-base text-fg">{children}</body>
    </html>
  );
}
