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

  common: {
    newTrip: "New trip",
    allTrips: "All trips",
    profile: "Profile",
    searchTrips: "Search trips",
    signOut: "Sign out",
    startPlanning: "Start planning",
  },

  /** Side rail, phone menu and top bars. */
  shell: {
    mainNav: "Main",
    yourTrips: "Your trips",
    account: "Account",
    more: "{count} more",
    signedOut: "Signed out",
    openMenu: "Open menu",
    closeMenu: "Close menu",
    collapseRail: "Collapse the sidebar",
    openRail: "Open the sidebar",
    openApp: "Open app",
    darkTheme: "Dark theme",
    lightTheme: "Light theme",
    switchToDark: "Switch to dark theme",
    switchToLight: "Switch to light theme",
    /** Short trip status after its name in the rail and the quick switch. */
    tripStatus: { draft: "Draft", generating: "Planning", failed: "Failed" },
  },

  quickSwitch: {
    placeholder: "Search trips by name or place",
    results: "Results",
    noMatch: "No trip or page matches “{query}”.",
    groupTrips: "Trips",
    groupPages: "Go to",
  },

  /** "Starts in · 110 days", "Happening now · Day 2 of 5", "Ended · 3 days ago". */
  countdown: {
    startsIn: "Starts in",
    starts: "Starts",
    happeningNow: "Happening now",
    ended: "Ended",
    days: { one: "{count} day", other: "{count} days" },
    tomorrow: "Tomorrow",
    yesterday: "Yesterday",
    dayOf: "Day {day} of {total}",
    daysAgo: { one: "{count} day ago", other: "{count} days ago" },
    /** As one phrase on a card. */
    inDays: { one: "In {count} day", other: "In {count} days" },
    endedAgo: { one: "Ended {count} day ago", other: "Ended {count} days ago" },
    endedYesterday: "Ended yesterday",
  },

  landing: {
    badge: "AI travel planner",
    heading: "Tell it about your trip.",
    headingAccent: "Get a real plan.",
    lead: "A day-by-day itinerary with real places on a map, shaped around how you like to travel. Then refine it in chat.",
    example: "A slow week in Kyoto in April. We love temples, tea and tiny restaurants…",
    featuresHeading: "Planning that keeps up with you",
    features: {
      describe: {
        title: "Just describe it",
        body: "Say it like you'd tell a friend. If something important is missing, you get one quick question.",
      },
      places: {
        title: "Real places, on a map",
        body: "Every stop is matched to a real venue with hours and ratings, grouped by neighborhood.",
      },
      chat: {
        title: "Refine by chatting",
        body: "Ask for a slower morning or a better dinner. Changes land in the plan, not in a wall of text.",
      },
      undo: {
        title: "Undo anything",
        body: "Every change is versioned, so trying an idea never costs you the plan you liked.",
      },
    },
    previewHeading: "Your itinerary and map, side by side",
    preview: {
      day: "Day 1 · Fri",
      title: "Gates and gardens",
      stops: "4 stops",
      sight: "Sight",
      food: "Food",
      rows: {
        shrine: "Shrine walk at sunrise",
        coffee: "Espresso and pastries",
        market: "Market lunch crawl",
        garden: "Zen garden, quiet hour",
      },
    },
  },

  signIn: {
    title: "Sign in",
    heading: "Sign in to Travel Planner",
    lead: "Use your Google account to see and plan your trips.",
    google: "Continue with Google",
    startFailed: "Couldn't start Google sign-in.",
    notCompleted: "Sign-in didn't complete. This planner only accepts approved Google accounts.",
  },

  trips: {
    title: "Trips",
    heading: "Your trips",
    lead: "Plan, refine and keep every trip in one place.",
    composerLabel: "Plan a new trip",
    composerPlaceholder: "Where to next? Describe a trip…",
    emptyTitle: "No trips yet",
    emptyBody: "Tell me where you're going and you'll get a day-by-day plan you can refine in chat.",
    emptyCta: "Plan your first trip",
    summaryUpcoming: "{count} upcoming",
    summaryDays: { one: "{count} day planned", other: "{count} days planned" },
    viewLabel: "Show trips as",
    viewCards: "Cards",
    viewList: "List",
    viewCardsTitle: "Show as cards",
    viewListTitle: "Show as list",
    afterThat: "After that",
    past: "Past",
    upcoming: "Upcoming",
    status: { draft: "Not planned", generating: "Planning…", failed: "Failed" },
    withinBudget: "Within budget",
    mayGoOver: "May go over",
    overBudget: "Over budget",
    noBudget: "No budget set",
    /** After the estimate: "≈ €2,400 of €3,000". */
    ofBudget: " of {amount}",
    /** After the estimate when there's no budget: "≈ €2,400 for 2". */
    forTravelers: " for {count}",
    allBooked: "All booked",
    nothingToBook: "Nothing to book",
    late: "{count} late",
    toBook: "{count} to book",
    firstBy: "first by {date}",
    nextIn: { one: "Next trip · in {count} day", other: "Next trip · in {count} days" },
    nextTomorrow: "Next trip · tomorrow",
    happeningNow: "Happening now · {value}",
    datesYear: "Dates · {year}",
    length: "Length",
    travelers: "Travelers",
    /** "5 days · 4 nights" */
    stay: "{days} · {nights}",
    days: { one: "{count} day", other: "{count} days" },
    nights: { one: "{count} night", other: "{count} nights" },
    daysShort: "{count}d",
    adults: { one: "{count} adult", other: "{count} adults" },
    children: { one: "{count} child", other: "{count} children" },
    /** "2 adults, 1 child" */
    people: "{adults}, {children}",
    /** "Fri 10 Apr → Mon 13 Apr 2026" */
    dateSpanYear: "{start} → {end} {year}",
    openTrip: "Open trip",
    finishPlanning: "Finish planning",
    head: {
      starts: "Starts",
      trip: "Trip",
      dates: "Dates",
      budget: "Budget",
      bookings: "Bookings",
      countdown: "Countdown",
    },
  },

  profile: {
    title: "Traveler profile",
    lead: "The planner reads this before planning or changing any trip. Anything a specific trip says overrides it.",
    save: "Save profile",
    saved: "Saved",
    about: "About your profile",
    filled: "{filled} of {total} filled",
    meter: "Profile filled in",
    missing: "Still missing",
    complete: "Everything is filled in",
    travel: "How you travel",
    travelLead: "How full a day should feel, and when it starts and ends.",
    pace: {
      relaxed: { name: "Relaxed", note: "About 3 stops a day" },
      balanced: { name: "Balanced", note: "4 to 5 stops, some downtime" },
      packed: { name: "Packed", note: "See as much as possible" },
    },
    gettingAround: "Getting around",
    money: "Money",
    moneyLead: "Used for trip budgets: totals, flights, entry fees and card fees.",
    taste: "Taste",
    cardFeeLabel: "Card fee abroad (%)",
    placeholders: {
      transport: "Walk up to 30 min; transit otherwise",
      avoid: "Long queues, peak-hour crowds",
      notes: "I like one unscheduled afternoon on longer trips.",
      homeAirport: "HND",
      passport: "e.g. Canada",
      cardFeePercent: "e.g. 2.5, or 0 for none",
      dailyBudget: "Mid-range; happy to splurge on one great dinner per trip",
      interests: "Architecture, specialty coffee, neighborhood walks, contemporary art, hiking with a view",
      food: "No shellfish. Love noodles and izakayas. Prefer places locals go over famous spots.",
    },
    hints: {
      homeCurrency: "Budgets are also shown in this.",
      homeAirport: "Where flights in trip budgets start from.",
      passport: "For visa and entry fees in trip budgets.",
      cardFeePercent: "What your card charges on spending in other currencies.",
    },
    /** Each field's label, and what filling it in is good for (the "Still missing" list). */
    fields: {
      pace: { label: "Pace", why: "how full a day is" },
      dayStart: { label: "Day starts", why: "the first stop" },
      dayEnd: { label: "Day ends", why: "the last stop" },
      transport: { label: "Transport", why: "how you get between stops" },
      avoid: { label: "Avoid", why: "what to leave out" },
      notes: { label: "Anything else", why: "your own rules" },
      homeCurrency: { label: "Home currency", why: "converted totals" },
      homeAirport: { label: "Home airport", why: "flights in budgets" },
      passport: { label: "Passport country", why: "visa and entry fees" },
      cardFeePercent: { label: "Card fee abroad", why: "card fees in budgets" },
      dailyBudget: { label: "Daily budget", why: "price level of stops" },
      interests: { label: "Interests", why: "what goes in the plan" },
      food: { label: "Food", why: "where you eat" },
    },
  },
};

type Widen<T> = T extends string ? string : { [K in keyof T]: Widen<T[K]> };

export type Dictionary = Widen<typeof en>;
