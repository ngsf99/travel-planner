import "server-only";

import { BOOK_AHEAD_SYSTEM, type BookAheadInput, buildBookAheadMessage } from "./prompts";
import { BookAheadOutput } from "./schemas";
import { streamStructured } from "./structured";

/** Which stops and trip costs to book in advance, how far ahead, and where. */
export function adviseBookAhead(input: BookAheadInput): Promise<BookAheadOutput> {
  return streamStructured({
    label: "book-ahead",
    system: BOOK_AHEAD_SYSTEM,
    messages: [{ role: "user", content: buildBookAheadMessage(input) }],
    schema: BookAheadOutput,
    maxTokens: 8000,
    // General knowledge of how places take bookings: low effort keeps it quick and cheap.
    effort: "low",
  });
}
