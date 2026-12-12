/**
 * Trip ideas on the new-trip page: a fixed list, the same for everyone, ranked per traveler
 * by their profile's interests, the season and the trips they already have. No AI calls.
 * Client-safe (pure). The English text is here; other languages are in ideas-<locale>.ts,
 * applied with localizeIdea().
 */

import type { Locale } from "@/i18n/config";

import { IDEAS_JA } from "./ideas-ja";

export type IdeaLength = "weekend" | "week" | "long";
export type IdeaTag = "food" | "culture" | "nature" | "beach" | "city" | "coffee" | "wine";
export type IdeaIcon =
  "landmark" | "mountain" | "waves" | "food" | "coffee" | "wine" | "train" | "city" | "palm" | "snow" | "sun";

export type TripIdea = {
  id: string;
  /**
   * The cover photo's id on images.unsplash.com (free Unsplash licence, not Unsplash+). The file
   * is saved as public/ideas/<id>.webp at 640 × 384, so nothing is fetched from Unsplash.
   */
  unsplash: string;
  /** Shown on the tile and matched against the traveler's own trips. */
  place: string;
  country: string;
  title: string;
  /** Length and highlights, e.g. "3 days · tascas, miradouros, Sintra". */
  line: string;
  length: IdeaLength;
  /** Best months, 1 = January. */
  months: number[];
  tags: IdeaTag[];
  icon: IdeaIcon;
  /** Gradient shown behind the photo while it loads. */
  tone: "cool" | "warm" | "fresh";
  /** Put in the prompt box for the traveler to edit. Leaves dates and travelers to the intake chat. */
  prompt: string;
};

/** Length filters, in order. Labels: `t.newTrip.ideas.lengths`. */
export const IDEA_LENGTHS: IdeaLength[] = ["weekend", "week", "long"];

/** The parts of an idea that are written in a language. */
export type IdeaText = Pick<TripIdea, "place" | "country" | "title" | "line" | "prompt">;

/** Translations by language and idea id. English is TRIP_IDEAS itself. */
const IDEA_TEXT: Partial<Record<Locale, Record<string, IdeaText>>> = { ja: IDEAS_JA };

/** The idea in the page's language (English where a translation is missing). */
export function localizeIdea(idea: TripIdea, locale: Locale): TripIdea {
  const text = IDEA_TEXT[locale]?.[idea.id];
  return text ? { ...idea, ...text } : idea;
}

/** The idea's place in every language, to match against the traveler's own trips. */
function placeNames(idea: TripIdea): string[] {
  return [idea.place, ...Object.values(IDEA_TEXT).flatMap((byId) => (byId?.[idea.id] ? [byId[idea.id].place] : []))];
}

export const TRIP_IDEAS: TripIdea[] = [
  {
    id: "lisbon",
    unsplash: "1585208798174-6cedd86e019a",
    place: "Lisbon",
    country: "Portugal",
    title: "Tascas and tiles",
    line: "3 days · tascas, miradouros, Sintra",
    length: "weekend",
    months: [3, 4, 5, 6, 9, 10],
    tags: ["food", "wine", "city", "culture"],
    icon: "food",
    tone: "warm",
    prompt:
      "A long weekend in Lisbon: small tascas and local wine, tiled old streets, a sunset miradouro each evening and a day trip to Sintra.",
  },
  {
    id: "kyoto",
    unsplash: "1578469645742-46cae010e5d4",
    place: "Kyoto",
    country: "Japan",
    title: "Temples at dawn",
    line: "5 days · temples before the crowds",
    length: "week",
    months: [3, 4, 10, 11],
    tags: ["culture", "food", "coffee"],
    icon: "landmark",
    tone: "cool",
    prompt:
      "5 days in Kyoto: the big temples early before the crowds, quiet back streets, good coffee, and dinners where locals eat. A day in Nara too.",
  },
  {
    id: "madeira",
    unsplash: "1680382975706-a4c5970d9082",
    place: "Madeira",
    country: "Portugal",
    title: "Levada walks",
    line: "6 days · cliffs, gardens, ocean views",
    length: "week",
    months: [4, 5, 6, 9, 10],
    tags: ["nature", "food"],
    icon: "mountain",
    tone: "fresh",
    prompt:
      "6 days in Madeira: levada and ridge walks with big views, the gardens of Funchal, sea pools, and relaxed seafood dinners. We'll hire a car.",
  },
  {
    id: "seoul",
    unsplash: "1638964663550-e2123ac8900b",
    place: "Seoul",
    country: "South Korea",
    title: "Cafés and palaces",
    line: "5 days · neighbourhoods and night markets",
    length: "week",
    months: [4, 5, 9, 10, 11],
    tags: ["city", "coffee", "food", "culture"],
    icon: "city",
    tone: "cool",
    prompt:
      "5 days in Seoul: palaces and hanok streets, a different neighbourhood each day, specialty cafés, night markets and Korean barbecue.",
  },
  {
    id: "japan",
    unsplash: "1763429493631-ee5978c985ea",
    place: "Tokyo to Kyoto",
    country: "Japan",
    title: "Japan, slowly",
    line: "2 weeks · cities, onsen and countryside",
    length: "long",
    months: [3, 4, 5, 10, 11],
    tags: ["culture", "food", "nature", "city"],
    icon: "train",
    tone: "cool",
    prompt:
      "Two slow weeks in Japan by train: Tokyo, a night at an onsen ryokan in the mountains, Kanazawa and Kyoto. Food markets, temples and some easy hikes.",
  },
  {
    id: "alps",
    unsplash: "1604771399274-5171e3655d41",
    place: "Swiss Alps",
    country: "Switzerland",
    title: "Lakes and high trails",
    line: "1 week · trains, lakes, summits",
    length: "week",
    months: [6, 7, 8, 9],
    tags: ["nature"],
    icon: "mountain",
    tone: "fresh",
    prompt:
      "A week in the Swiss Alps by train: two bases, mountain hikes with lake views, a scenic railway and a swim in a lake. Moderate hikes, nothing technical.",
  },
  {
    id: "copenhagen",
    unsplash: "1761408631616-28be60406669",
    place: "Copenhagen",
    country: "Denmark",
    title: "Bikes and bakeries",
    line: "3 days · harbour, design, Nordic food",
    length: "weekend",
    months: [5, 6, 7, 8, 9],
    tags: ["food", "coffee", "city"],
    icon: "coffee",
    tone: "cool",
    prompt:
      "A weekend in Copenhagen by bike: bakeries and coffee, a harbour swim, design shops, and one special new Nordic dinner.",
  },
  {
    id: "bali",
    unsplash: "1555400038-63f5ba517a47",
    place: "Bali",
    country: "Indonesia",
    title: "Rice terraces and reefs",
    line: "10 days · Ubud, coast, snorkelling",
    length: "long",
    months: [4, 5, 6, 7, 8, 9, 10],
    tags: ["nature", "beach", "food"],
    icon: "palm",
    tone: "fresh",
    prompt:
      "10 days in Bali: a few days in Ubud for rice terraces, temples and waterfalls, then a quieter coast for snorkelling and beach time. Unhurried.",
  },
  {
    id: "mexico-city",
    unsplash: "1739224739508-858899e29a35",
    place: "Mexico City",
    country: "Mexico",
    title: "Tacos and murals",
    line: "5 days · markets, museums, mezcal",
    length: "week",
    months: [10, 11, 12, 1, 2, 3, 4],
    tags: ["food", "culture", "city"],
    icon: "food",
    tone: "warm",
    prompt:
      "5 days in Mexico City: taco stands and markets, the murals and the anthropology museum, leafy Roma and Condesa, a day at Teotihuacan, and mezcal bars.",
  },
  {
    id: "rome",
    unsplash: "1552832230-c0197dd311b5",
    place: "Rome",
    country: "Italy",
    title: "Ruins and trattorias",
    line: "3 days · ancient Rome, Trastevere",
    length: "weekend",
    months: [3, 4, 5, 9, 10, 11],
    tags: ["culture", "food", "wine"],
    icon: "landmark",
    tone: "warm",
    prompt:
      "A long weekend in Rome: the Colosseum and Forum early, the Vatican without rushing, evening walks in Trastevere and long trattoria dinners.",
  },
  {
    id: "iceland",
    unsplash: "1476610182048-b716b8518aae",
    place: "Iceland",
    country: "Iceland",
    title: "The ring road",
    line: "10 days · waterfalls, glaciers, hot springs",
    length: "long",
    months: [6, 7, 8, 9],
    tags: ["nature"],
    icon: "snow",
    tone: "cool",
    prompt:
      "10 days driving Iceland's ring road: waterfalls, black-sand beaches, a glacier walk, puffins and a hot spring most evenings.",
  },
  {
    id: "singapore",
    unsplash: "1517570123306-d58896657b2c",
    place: "Singapore",
    country: "Singapore",
    title: "Hawker centres",
    line: "3 days · hawker food, gardens, neighbourhoods",
    length: "weekend",
    months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    tags: ["food", "city"],
    icon: "city",
    tone: "fresh",
    prompt:
      "3 days in Singapore eating our way through hawker centres, with Gardens by the Bay, Chinatown, Kampong Glam and Tiong Bahru in between.",
  },
  {
    id: "puglia",
    unsplash: "1600160805984-2d44e4a1a903",
    place: "Puglia",
    country: "Italy",
    title: "White towns and coves",
    line: "1 week · trulli, beaches, long lunches",
    length: "week",
    months: [5, 6, 9, 10],
    tags: ["beach", "food", "wine"],
    icon: "sun",
    tone: "warm",
    prompt:
      "A week in Puglia by car: whitewashed towns and trulli, swimming coves, olive groves, and long lunches with local wine.",
  },
  {
    id: "marrakech",
    unsplash: "1772580310425-63f2290c2ba7",
    place: "Marrakech",
    country: "Morocco",
    title: "Souks and riads",
    line: "4 days · medina, gardens, Atlas day trip",
    length: "weekend",
    months: [3, 4, 5, 10, 11],
    tags: ["culture", "food"],
    icon: "landmark",
    tone: "warm",
    prompt:
      "4 days in Marrakech staying in a riad: the souks and medina, gardens, a hammam, rooftop dinners and a day trip to the Atlas mountains.",
  },
  {
    id: "vietnam",
    unsplash: "1563354860-799d15199ac3",
    place: "Vietnam",
    country: "Vietnam",
    title: "North to south",
    line: "2 weeks · Hanoi, Ha Long, Hoi An",
    length: "long",
    months: [2, 3, 4, 10, 11],
    tags: ["food", "culture", "nature", "beach"],
    icon: "food",
    tone: "fresh",
    prompt:
      "Two weeks in Vietnam from north to south: Hanoi street food, a night on Ha Long Bay, Hoi An's old town and beach, and Ho Chi Minh City.",
  },
  {
    id: "porto",
    unsplash: "1591040973846-61888c2de010",
    place: "Porto",
    country: "Portugal",
    title: "Port and vineyards",
    line: "4 days · riverside, cellars, Douro valley",
    length: "weekend",
    months: [5, 6, 9, 10],
    tags: ["wine", "food", "city"],
    icon: "wine",
    tone: "warm",
    prompt:
      "4 days in Porto: the riverside and tiled churches, port cellar tastings, francesinha, and a day in the Douro valley vineyards.",
  },
  {
    id: "tenerife",
    unsplash: "1605182054023-17d71f44aa11",
    place: "Tenerife",
    country: "Spain",
    title: "Winter sun and volcanoes",
    line: "1 week · beaches, Teide, whale watching",
    length: "week",
    months: [11, 12, 1, 2, 3],
    tags: ["beach", "nature"],
    icon: "waves",
    tone: "fresh",
    prompt:
      "A week of winter sun in Tenerife: beaches and sea pools, a hike on Mount Teide, whale watching, and a village in the Anaga mountains.",
  },
];

/** Word starts in the profile's interests and food text that point to each tag (accent-free, lower case). */
const TAG_WORDS: Record<IdeaTag, string[]> = {
  food: [
    "food",
    "eat",
    "restaurant",
    "noodle",
    "izakaya",
    "tapas",
    "market",
    "ramen",
    "sushi",
    "dinner",
    "taco",
    "street food",
  ],
  culture: [
    "temple",
    "shrine",
    "museum",
    "histor",
    "old street",
    "old town",
    "architecture",
    "art",
    "castle",
    "palace",
    "ruin",
  ],
  nature: ["hik", "mountain", "lake", "trail", "nature", "view", "forest", "national park", "waterfall", "outdoor"],
  beach: ["beach", "swim", "island", "snorkel", "dive", "diving", "surf", "seaside", "the sea", "coast"],
  city: ["neighbourhood", "neighborhood", "city", "nightlife", "bar", "shopping", "street"],
  coffee: ["coffee", "cafe", "espresso", "bakery", "bakeries"],
  wine: ["wine", "vineyard", "winery", "sake", "cocktail"],
};

/**
 * The same in Japanese, matched anywhere in the text (Japanese has no spaces between words).
 * Both lists are always checked, whatever language the profile was written in.
 */
const TAG_WORDS_JA: Record<IdeaTag, string[]> = {
  food: ["グルメ", "食べ", "食事", "料理", "レストラン", "麺", "ラーメン", "寿司", "居酒屋", "屋台", "市場", "ディナー"],
  culture: ["寺", "神社", "博物館", "美術", "歴史", "建築", "城", "宮殿", "遺跡", "アート", "町並み", "街並み"],
  nature: ["ハイキング", "登山", "山", "湖", "自然", "景色", "絶景", "森", "国立公園", "滝", "アウトドア", "トレイル"],
  beach: ["ビーチ", "海水浴", "海辺", "泳", "島", "シュノーケ", "ダイビング", "サーフ"],
  city: ["街歩き", "散策", "都市", "ナイトライフ", "バー", "買い物", "ショッピング", "路地"],
  coffee: ["コーヒー", "珈琲", "カフェ", "喫茶", "パン", "ベーカリー"],
  wine: ["ワイン", "ワイナリー", "日本酒", "酒蔵", "カクテル", "ビール"],
};

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Where `word` starts a word in `text` ("eat" doesn't match "great"), or -1. */
function wordAt(text: string, word: string): number {
  const match = new RegExp(`(^|[^a-z])${word}`).exec(text);
  return match ? match.index + match[1].length : -1;
}

/** Tags the traveler's own words point to, in the order they were found. */
export function profileTags(text: string): IdeaTag[] {
  const words = plain(text);
  if (!words.trim()) return [];
  return (Object.keys(TAG_WORDS) as IdeaTag[])
    .map((tag) => ({
      tag,
      at: Math.min(
        ...TAG_WORDS[tag].map((w) => wordAt(words, w)).filter((i) => i >= 0),
        ...TAG_WORDS_JA[tag].map((w) => text.indexOf(w)).filter((i) => i >= 0),
      ),
    }))
    .filter(({ at }) => Number.isFinite(at))
    .sort((a, b) => a.at - b.at)
    .map(({ tag }) => tag);
}

/** True if one of the idea's best months falls in the next four months after `month`. */
export function inSeasonSoon(idea: TripIdea, month: number): boolean {
  return [1, 2, 3, 4].some((ahead) => idea.months.includes(((month - 1 + ahead) % 12) + 1));
}

/**
 * Ranks the ideas for one traveler: matching interests count most, then being in season in
 * the next few months. Places they already have a trip to are left out. Ties keep list order.
 */
export function rankIdeas(
  ideas: TripIdea[],
  { tags, destinations, month }: { tags: IdeaTag[]; destinations: string[]; month: number },
): TripIdea[] {
  const taken = destinations.map(plain);
  return ideas
    .filter((idea) => !placeNames(idea).some((place) => taken.some((d) => d.includes(plain(place)))))
    .map((idea, i) => ({
      idea,
      i,
      score: idea.tags.filter((t) => tags.includes(t)).length * 3 + (inSeasonSoon(idea, month) ? 2 : 0),
    }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ idea }) => idea);
}

export const ideaPhoto = (idea: TripIdea) => `/ideas/${idea.id}.webp`;

/** Fired with the idea's prompt as `detail`; the trip composer puts it in its box. */
export const IDEA_EVENT = "trip-idea";
