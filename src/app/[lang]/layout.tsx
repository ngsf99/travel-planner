import type { Metadata, Viewport } from "next";
import { Figtree, Noto_Sans_JP } from "next/font/google";

import { I18nProvider } from "@/i18n/client";
import { LOCALES } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { RAIL_SCRIPT } from "@/lib/rail";
import { THEME_COLOR, THEME_SCRIPT } from "@/lib/theme";
import { TRIPS_VIEW_SCRIPT } from "@/lib/trips-view";

import "../globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });

// Japanese glyphs, after Figtree in --font-sans. Google serves it in unicode-range slices, so a
// page downloads only the slices its text uses (English pages: just the switcher's 日本語).
const notoSansJp = Noto_Sans_JP({ variable: "--font-noto-jp", preload: false, display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return {
    title: { default: t.meta.appName, template: `%s · ${t.meta.appName}` },
    description: t.meta.description,
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
  ],
};

// Every language is prerendered (Cache Components needs at least one value per root param).
export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export default async function RootLayout({ children }: LayoutProps<"/[lang]">) {
  const { t, locale } = await getT();
  return (
    // The inline script sets data-theme before first paint (saved choice, else the system's),
    // so the attribute may differ from what was rendered: hence suppressHydrationWarning. It also
    // sets data-rail when the side rail was left collapsed.
    <html
      lang={locale}
      data-theme="light"
      className={`${figtree.variable} ${notoSansJp.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT + ";" + RAIL_SCRIPT + ";" + TRIPS_VIEW_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-canvas font-sans text-base text-fg">
        <I18nProvider locale={locale} t={t}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
