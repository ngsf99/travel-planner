"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";

import { LogoMark } from "@/components/layout/logo";
import { useT } from "@/i18n/client";
import { askToNotify } from "@/lib/notify";
import { type IntakeResult, planFromPrompt } from "@/lib/trips/actions";
import { IDEA_EVENT } from "@/lib/trips/ideas";

type Turn = { role: "user" | "assistant"; content: string; quickReplies?: string[] };

/**
 * Chat-style "plan my trip" box. Each message goes to Claude with the whole conversation.
 * Claude either asks one follow-up (with quick replies) or the server creates the trip and
 * redirects to it, where planning starts. `profileNote` sits beside the send button (the page
 * passes a server component saying what the profile gives the planner).
 */
export function TripComposer({ profileNote }: { profileNote?: React.ReactNode }) {
  const { t } = useT();
  const words = t.newTrip;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const started = turns.length > 0;

  // An idea card puts its prompt here to edit; nothing is sent until the traveler does.
  useEffect(() => {
    function onIdea(e: Event) {
      const prompt = (e as CustomEvent<string>).detail;
      setInput(prompt);
      const box = inputRef.current;
      if (!box) return;
      box.focus();
      requestAnimationFrame(() => box.setSelectionRange(prompt.length, prompt.length));
      box.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    window.addEventListener(IDEA_EVENT, onIdea);
    return () => window.removeEventListener(IDEA_EVENT, onIdea);
  }, []);

  function submit(text: string) {
    const message = text.trim();
    if (!message || pending) return;
    const previous = turns;
    const next: Turn[] = [...turns, { role: "user", content: message }];
    setTurns(next);
    setInput("");
    setError(null);
    // Planning takes a minute or two: ask now (a send counts as a click) so the app can say when it's done.
    askToNotify();

    startTransition(async () => {
      let result: IntakeResult | undefined;
      try {
        result = await planFromPrompt(next.map(({ role, content }) => ({ role, content })));
      } catch {
        result = { error: words.lostConnection };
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
    <div className="space-y-5" data-started={started || undefined}>
      <ol className="space-y-4 empty:hidden" aria-live="polite">
        {started && <AssistantBubble>{words.greeting}</AssistantBubble>}
        {turns.map((turn, i) =>
          turn.role === "user" ? (
            <li key={i} className="flex justify-end">
              <p className="max-w-[85%] rounded-2xl rounded-tr-md grad-cool px-4 py-2.5">{turn.content}</p>
            </li>
          ) : (
            <AssistantBubble key={i}>{turn.content}</AssistantBubble>
          ),
        )}
        {pending && (
          <AssistantBubble>
            <span className="flex items-center gap-2 text-fg-muted">
              <TypingDots /> {words.reading}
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
          {words.promptLabel}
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
          placeholder={started ? words.replyPlaceholder : words.placeholder}
          className="composer-input max-h-56 min-h-14 px-2 pt-1.5"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <div className="min-w-0 pl-2">{profileNote}</div>
          <button type="submit" disabled={pending || !input.trim()} className="btn btn-primary">
            {started ? words.send : t.common.startPlanning}
            <ArrowRight className="size-4" aria-hidden />
          </button>
        </div>
      </form>

      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function AssistantBubble({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <LogoMark className="size-9 rounded-full" />
      <div className="max-w-[85%] rounded-2xl rounded-tl-md bg-surface px-4 py-2.5 shadow-xs">{children}</div>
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
