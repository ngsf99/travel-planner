"use client";

import { ArrowRight, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";

import { LogoMark } from "@/components/layout/logo";
import { type IntakeResult, planFromPrompt } from "@/lib/trips/actions";

type Turn = { role: "user" | "assistant"; content: string; quickReplies?: string[] };

const GREETING =
  "Where are you headed? Tell me the place, roughly when, who's coming and what you're into, and I'll plan the rest.";

const STARTERS = [
  "A long weekend in Lisbon for food and wine",
  "Two slow weeks in Japan next spring",
  "Hiking and lakes in the Swiss Alps this summer",
  "Somewhere warm with great beaches. Where should we go?",
];

/**
 * Chat-style "plan my trip" box. Each message goes to Claude with the whole conversation.
 * Claude either asks one follow-up (with quick replies) or the server creates the trip and
 * redirects to it, where planning starts.
 */
export function TripComposer() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const started = turns.length > 0;

  function submit(text: string) {
    const message = text.trim();
    if (!message || pending) return;
    const previous = turns;
    const next: Turn[] = [...turns, { role: "user", content: message }];
    setTurns(next);
    setInput("");
    setError(null);

    startTransition(async () => {
      let result: IntakeResult | undefined;
      try {
        result = await planFromPrompt(next.map(({ role, content }) => ({ role, content })));
      } catch {
        result = { error: "Lost the connection. Please try again." };
      }
      if (!result) return; // the trip was created and we're navigating to it
      if ("error" in result) {
        setError(result.error);
        setTurns(previous);
        setInput(message);
        return;
      }
      setTurns([...next, { role: "assistant", content: result.reply, quickReplies: result.quickReplies }]);
      inputRef.current?.focus();
    });
  }

  const last = turns.at(-1);

  return (
    <div className="space-y-5">
      <ol className="space-y-4" aria-live="polite">
        <AssistantBubble>{GREETING}</AssistantBubble>
        {turns.map((turn, i) =>
          turn.role === "user" ? (
            <li key={i} className="flex justify-end">
              <p className="max-w-[85%] rounded-2xl rounded-tr-md bg-accent px-4 py-2.5 text-accent-fg">{turn.content}</p>
            </li>
          ) : (
            <AssistantBubble key={i}>{turn.content}</AssistantBubble>
          ),
        )}
        {pending && (
          <AssistantBubble>
            <span className="flex items-center gap-2 text-fg-muted">
              <TypingDots /> Reading your trip…
            </span>
          </AssistantBubble>
        )}
      </ol>

      {!pending && last?.role === "assistant" && last.quickReplies && last.quickReplies.length > 0 && (
        <div className="flex flex-wrap gap-2 pl-12">
          {last.quickReplies.map((reply) => (
            <button key={reply} type="button" className="chip" onClick={() => submit(reply)}>
              {reply}
            </button>
          ))}
        </div>
      )}

      <form
        className="composer p-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit(input);
        }}
      >
        <label htmlFor="trip-prompt" className="sr-only">
          Describe your trip
        </label>
        <textarea
          id="trip-prompt"
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit(input);
            }
          }}
          rows={2}
          maxLength={2000}
          autoFocus
          placeholder={
            started
              ? "Reply…"
              : "Honeymoon in Lisbon for 5 days in early May. We love food, wine and sunset views…"
          }
          className="composer-input max-h-56 min-h-14 px-2 pt-1.5"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <Link href="/profile" className="link-muted inline-flex items-center gap-1.5 pl-2 text-xs font-semibold">
            <Sparkles className="size-3.5" aria-hidden />
            Uses your traveler profile
          </Link>
          <button type="submit" disabled={pending || !input.trim()} className="btn btn-primary">
            {started ? "Send" : "Start planning"}
            <ArrowRight className="size-4" aria-hidden />
          </button>
        </div>
      </form>

      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}

      {!started && (
        <div className="flex flex-wrap justify-center gap-2">
          {STARTERS.map((starter) => (
            <button
              key={starter}
              type="button"
              className="chip"
              onClick={() => {
                setInput(starter);
                inputRef.current?.focus();
              }}
            >
              {starter}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function AssistantBubble({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <LogoMark className="size-9 rounded-full" />
      <div className="max-w-[85%] rounded-2xl rounded-tl-md border bg-surface px-4 py-2.5 shadow-xs">{children}</div>
    </li>
  );
}

function TypingDots() {
  return (
    <span className="flex gap-1" aria-hidden>
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="size-1.5 animate-bounce rounded-full bg-accent-strong"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}
