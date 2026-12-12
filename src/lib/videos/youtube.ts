import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { placeVideos } from "@/db/schema";
import type { Locale } from "@/i18n/config";
import { AppError } from "@/lib/errors";
import type { ActivityCategory, ItinerarySnapshot, PlaceInfo, PlaceVideo } from "@/lib/trips/types";

/** YouTube's API terms allow keeping its data for 30 days; refresh after that. */
export const VIDEO_TTL_DAYS = 30;

/** Videos per stop. A search costs the same for 1 or 50 results; fewer keeps the card short. */
const PER_PLACE = 2;

/** Stops worth a video. Transport, lodging, rest and other stops get none, to save searches. */
const VIDEO_CATEGORIES: readonly ActivityCategory[] = ["sight", "food", "activity", "shopping", "nightlife"];

const SEARCH_URL = "https://www.googleapis.com/youtube/v3/search";

function apiKey(): string | null {
  return process.env.YOUTUBE_API_KEY || null;
}

export function videosConfigured(): boolean {
  return apiKey() !== null;
}

/** The plan's places that get videos, in plan order (so the first days fill first). */
export function videoPlaceIds(snapshot: ItinerarySnapshot): string[] {
  const ids = new Set<string>();
  for (const activity of snapshot.days.flatMap((d) => d.activities)) {
    if (activity.placeId && VIDEO_CATEGORIES.includes(activity.category)) ids.add(activity.placeId);
  }
  return [...ids];
}

/**
 * Cached videos for these places, and which places still need a search (never searched, or older
 * than VIDEO_TTL_DAYS; stale videos are still returned until they're replaced).
 */
export async function cachedVideos(
  placeIds: string[],
  language: Locale,
): Promise<{ videos: Record<string, PlaceVideo[]>; missing: string[] }> {
  if (placeIds.length === 0) return { videos: {}, missing: [] };
  const rows = await db
    .select()
    .from(placeVideos)
    .where(and(inArray(placeVideos.placeId, placeIds), eq(placeVideos.language, language)));
  const cutoff = Date.now() - VIDEO_TTL_DAYS * 86_400_000;
  const fresh = new Set(rows.filter((r) => r.fetchedAt.getTime() >= cutoff).map((r) => r.placeId));
  return {
    videos: Object.fromEntries(rows.filter((r) => r.videos.length > 0).map((r) => [r.placeId, r.videos])),
    missing: placeIds.filter((id) => !fresh.has(id)),
  };
}

type SearchResponse = {
  items?: { id?: { videoId?: string }; snippet?: { title?: string; channelTitle?: string } }[];
  error?: { errors?: { reason?: string }[] };
};

/** YouTube returns titles HTML-escaped ("Kyoto&#39;s best"). */
function unescape(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * Up to PER_PLACE short, embeddable videos for a search. One search.list call: the daily free
 * quota allows about 100. Throws AppError "videosQuota" when it's used up, "videosRefused" when
 * the key can't use the YouTube Data API, "videos" otherwise.
 */
export async function searchVideos(query: string, language: Locale): Promise<PlaceVideo[]> {
  const key = apiKey();
  if (!key) return [];
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    q: query,
    maxResults: String(PER_PLACE),
    videoEmbeddable: "true",
    videoSyndicated: "true",
    videoDuration: "short",
    safeSearch: "moderate",
    relevanceLanguage: language,
    fields: "items(id/videoId,snippet/title,snippet/channelTitle)",
    key,
  });
  const response = await fetch(`${SEARCH_URL}?${params}`, { signal: AbortSignal.timeout(8_000) });
  const data = (await response.json().catch(() => ({}))) as SearchResponse;
  if (!response.ok) {
    const reason = data.error?.errors?.[0]?.reason ?? "";
    console.warn(`[youtube] search failed (${response.status} ${reason}) for "${query}"`);
    if (reason === "quotaExceeded" || reason === "dailyLimitExceeded") throw new AppError("videosQuota");
    if (response.status === 403 || response.status === 400) throw new AppError("videosRefused");
    throw new AppError("videos");
  }
  return (data.items ?? [])
    .filter((item) => item.id?.videoId)
    .map((item) => ({
      id: item.id!.videoId!,
      title: unescape(item.snippet?.title ?? ""),
      channel: unescape(item.snippet?.channelTitle ?? ""),
    }))
    .slice(0, PER_PLACE);
}

async function saveVideos(placeId: string, language: Locale, videos: PlaceVideo[]): Promise<void> {
  const fetchedAt = new Date();
  await db
    .insert(placeVideos)
    .values({ placeId, language, videos, fetchedAt })
    .onConflictDoUpdate({ target: [placeVideos.placeId, placeVideos.language], set: { videos, fetchedAt } });
}

/** The city part of a destination ("Kyoto, Japan" → "Kyoto"), to make each search specific. */
function city(destination: string): string {
  return destination.split(",")[0]?.trim() ?? destination;
}

/**
 * Searches YouTube for each place that needs it, saving the results (including "nothing found").
 * Stops at the first quota or key error, so a used-up quota costs no more calls.
 */
export async function fillMissingVideos(
  placeIds: string[],
  places: Record<string, PlaceInfo>,
  destination: string,
  language: Locale,
): Promise<void> {
  const area = city(destination);
  for (let i = 0; i < placeIds.length; i += 4) {
    await Promise.all(
      placeIds.slice(i, i + 4).map(async (id) => {
        const place = places[id];
        if (!place) return;
        const query = place.name.includes(area) ? place.name : `${place.name} ${area}`;
        await saveVideos(id, language, await searchVideos(query, language));
      }),
    );
  }
}
