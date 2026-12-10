// English, the source language. Its shape is the Dictionary type, so every other language must
// have the same keys (a missing one fails typecheck). Plain strings and objects only: `{name}`
// placeholders are filled by fmt(), and { one, other } pairs by plural() (see ../format.ts).

export const en = {
  meta: {
    appName: "Travel Planner",
    description: "Tell it about your trip. Get a day-by-day plan with real places on a map.",
  },
  language: {
    label: "Language",
    /** Shown on the switcher, in the language it switches to. */
    switchTo: "English",
    hint: "The app's language. New trips are planned in it too.",
  },
};

type Widen<T> = T extends string ? string : { [K in keyof T]: Widen<T[K]> };

export type Dictionary = Widen<typeof en>;
