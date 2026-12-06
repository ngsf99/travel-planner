"use client";

import { ArrowUp, LoaderCircle, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { LogoMark } from "@/components/layout/logo";
import { readNdjson } from "@/lib/ndjson";
import { undoChange } from "@/lib/trips/actions";
import type { ChatMessageView } from "@/lib/trips/types";

const SUGGESTIONS = [
  "Make day 2 more relaxed",
  "Add a great local dinner every night",
  "Swap day 1 and day 2",
  "Replace the museum with something outdoors",
];

type Props = {
  tripId: string;
  messages: ChatMessageView[];
  className?: string;
  /** Lets other parts of the page send a message (e.g. "Make it cheaper"). */
  /** Sends a message from elsewhere on the page. Returns false while the assistant is busy. */
  sendRef?: React.RefObject<((text: string) => boolean) | null>;
};

export function ChatPanel({ tripId, messages, className = "", sendRef }: Props) {
  const router = useRouter();
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<{ text: string; status: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const [undoing, startUndo] = useTransition();
  const listRef = useRef<HTMLDivElement>(null);

  const busy = pending !== null || refreshing || undoing;

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, pending?.status]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setInput("");
    setError(null);
    setPending({ text: message, status: "Sending…" });

    let failure: string | null = null;
    try {
      const response = await fetch(`/api/trips/${tripId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        failure = data.error ?? "Couldn't send that.";
      } else {
        await readNdjson(response, (event) => {
          if (event.type === "status") setPending({ text: message, status: event.message });
          if (event.type === "error") failure = event.message;
        });
      }
    } catch {
      failure = "Lost the connection. Check whether the change went through, then try again.";
    }

    if (failure) {
      setError(failure);
      setInput(message);
    }
    // Clear the pending bubble in the same transition that brings in the saved messages.
    startRefresh(() => {
      router.refresh();
      setPending(null);
    });
  }

  useEffect(() => {
    if (!sendRef) return;
    sendRef.current = (text: string) => {
      if (busy) return false;
      void send(text);
      return true;
    };
    return () => {
      sendRef.current = null;
    };
  });

  function undo(messageId: string) {
    setError(null);
    startUndo(async () => {
      const result = await undoChange(tripId, messageId);
      if (result.error) setError(result.error);
    });
  }

  return (
    <section id="trip-chat" className={`card flex flex-col overflow-hidden ${className}`}>
      <header className="card-header">
        <div className="flex items-center gap-2.5">
          <LogoMark className="size-8 rounded-full" />
          <div>
            <h2 className="text-sm">Trip assistant</h2>
            <p className="text-xs text-fg-subtle">Changes apply to the plan and can be undone</p>
          </div>
        </div>
      </header>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 && !pending && (
          <div className="space-y-3">
            <p className="text-fg-muted">Try one of these, or ask for anything:</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => send(s)} disabled={busy} className="chip">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) =>
          m.role === "user" ? (
            <p key={m.id} className="ml-10 rounded-2xl rounded-br-md bg-accent px-3.5 py-2.5 text-accent-fg">
              {m.content}
            </p>
          ) : (
            <div key={m.id} className="mr-10">
              <p className="rounded-2xl rounded-bl-md bg-surface-muted px-3.5 py-2.5 leading-relaxed">{m.content}</p>
              {m.changeCount > 0 && (
                <div className="mt-1.5 flex items-center gap-3 pl-1 text-xs text-fg-subtle">
                  <span className="tabular-nums">
                    {m.undone ? "Undone" : `${m.changeCount} change${m.changeCount === 1 ? "" : "s"}`}
                  </span>
                  {m.canUndo && (
                    <button
                      type="button"
                      onClick={() => undo(m.id)}
                      disabled={busy}
                      className="link flex items-center gap-1 text-xs disabled:opacity-50"
                    >
                      <Undo2 className="size-3" aria-hidden /> Undo
                    </button>
                  )}
                </div>
              )}
            </div>
          ),
        )}

        {pending && (
          <>
            <p className="ml-10 rounded-2xl rounded-br-md bg-accent px-3.5 py-2.5 text-accent-fg">{pending.text}</p>
            <p className="mr-10 flex items-center gap-2 px-1 text-fg-muted" aria-live="polite">
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
              {pending.status}
            </p>
          </>
        )}
      </div>

      {error && (
        <p role="alert" className="mx-4 mb-2 rounded-md bg-danger-soft px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}

      <form
        className="composer m-3 mt-1 flex items-end gap-2 p-2 shadow-sm"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send(input);
            }
          }}
          rows={1}
          maxLength={2000}
          placeholder="Ask for a change…"
          aria-label="Message"
          className="composer-input max-h-32 min-h-9 px-2 py-1.5 text-base"
        />
        <button type="submit" disabled={busy || !input.trim()} className="btn btn-primary btn-icon" aria-label="Send">
          {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <ArrowUp className="size-4" aria-hidden />}
        </button>
      </form>
    </section>
  );
}
