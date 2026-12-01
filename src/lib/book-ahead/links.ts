// Booking links built from search pages that are known to work, never guessed page addresses.

import type { BookAheadItem } from "@/lib/trips/types";

/** Hot Pepper's area codes by prefecture (read from hotpepper.jp's own area picker). */
const HOTPEPPER_AREA: Record<string, string> = {
  hokkaido: "SA41", aomori: "SA51", iwate: "SA52", miyagi: "SA53", akita: "SA54", yamagata: "SA55",
  fukushima: "SA56", tokyo: "SA11", kanagawa: "SA12", saitama: "SA13", chiba: "SA14", ibaraki: "SA15",
  tochigi: "SA16", gunma: "SA17", niigata: "SA61", toyama: "SA62", ishikawa: "SA63", fukui: "SA64",
  yamanashi: "SA65", nagano: "SA66", gifu: "SA31", shizuoka: "SA32", aichi: "SA33", mie: "SA34",
  shiga: "SA21", kyoto: "SA22", osaka: "SA23", hyogo: "SA24", nara: "SA25", wakayama: "SA26",
  tottori: "SA71", shimane: "SA72", okayama: "SA73", hiroshima: "SA74", yamaguchi: "SA75",
  tokushima: "SA81", kagawa: "SA82", ehime: "SA83", kochi: "SA84", fukuoka: "SA91", saga: "SA92",
  nagasaki: "SA93", kumamoto: "SA94", oita: "SA95", miyazaki: "SA96", kagoshima: "SA97", okinawa: "SA98",
};

/** "Kyoto", "Kyoto Prefecture", "Kyōto-fu" → "kyoto" (also Tabelog's prefecture path), or null. */
function prefectureKey(prefecture: string): string | null {
  const key = prefecture
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[-\s]*(prefecture|metropolis|-to|-fu|-ken|-do)$/g, "")
    .trim();
  return key in HOTPEPPER_AREA ? key : null;
}

/** "Kyoto" → "SA22". */
export function hotpepperArea(prefecture: string): string | null {
  const key = prefectureKey(prefecture);
  return key ? HOTPEPPER_AREA[key] : null;
}

const enc = encodeURIComponent;

/** Tabelog and Hot Pepper searches for Japanese restaurants, the place on Google Maps, and a web search. */
export function bookingLinks(input: {
  item: Pick<BookAheadItem, "key" | "localName" | "sites" | "prefecture">;
  title: string;
  destination: string;
  googleMapsUri: string | null;
}): { label: string; url: string }[] {
  const { item, title } = input;
  const name = item.localName.trim() || title;
  const links: { label: string; url: string }[] = [];
  if (item.sites.includes("tabelog")) {
    // Searching within the prefecture finds the right place far more often than nationwide.
    const pref = prefectureKey(item.prefecture);
    links.push({ label: "Tabelog", url: `https://tabelog.com/${pref ? `${pref}/` : ""}rstLst/?vs=1&sw=${enc(name)}` });
  }
  const area = item.sites.includes("hotpepper") ? hotpepperArea(item.prefecture) : null;
  if (area) {
    links.push({ label: "Hot Pepper", url: `https://www.hotpepper.jp/CSP/psh010/doBasic?SA=${area}&FWT=${enc(name)}` });
  }
  if (input.googleMapsUri) links.push({ label: "Google Maps", url: input.googleMapsUri });
  const place = input.destination.split(",")[0].trim();
  const query =
    item.key === "cost:stay"
      ? `hotels in ${input.destination}`
      : item.key === "cost:getting_there"
        ? `${title} tickets`
        : item.key === "cost:transfers"
          ? `${place} airport transfer`
          : item.prefecture
            ? `${name} 予約`
            : `${title} ${place} booking`;
  links.push({ label: "Search", url: `https://www.google.com/search?q=${enc(query)}` });
  return links;
}
