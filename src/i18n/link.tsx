"use client";

import NextLink from "next/link";
import type { ComponentProps } from "react";

import { useT } from "./client";
import { localePath, stripLocale } from "./config";

/**
 * next/link for app paths: "/trips" becomes "/ja/trips" on a Japanese page. Use it for every
 * link inside the app (server or client components); a plain next/link to "/trips" still works
 * but costs a redirect through the proxy. External URLs, "#…" and already-prefixed paths pass
 * through unchanged.
 */
export function Link({ href, ...props }: ComponentProps<typeof NextLink>) {
  const { locale } = useT();
  const localized =
    typeof href === "string" && href.startsWith("/") && !href.startsWith("//") && !stripLocale(href).locale
      ? localePath(locale, href)
      : href;
  return <NextLink href={localized} {...props} />;
}
