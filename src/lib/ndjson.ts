// Newline-delimited JSON progress streams between route handlers and the browser.

export type ProgressEvent =
  | { type: "status"; message: string }
  | { type: "done"; changeCount?: number }
  | { type: "error"; message: string };

/**
 * Server side: runs `work` and streams its events. The work keeps going if the browser
 * disconnects, so a generation that's underway still gets saved.
 */
export function ndjsonResponse(
  /** Shown if `work` throws, in the page's language. */
  fallbackError: string,
  work: (send: (event: ProgressEvent) => void) => Promise<void>,
): Response {
  const encoder = new TextEncoder();
  let open = true;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: ProgressEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          open = false;
        }
      };
      work(send)
        .catch((error: unknown) => {
          console.error("[stream]", error);
          send({ type: "error", message: fallbackError });
        })
        .finally(() => {
          if (!open) return;
          open = false;
          try {
            controller.close();
          } catch {
            // already closed by the client
          }
        });
    },
    cancel() {
      open = false;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

/** Browser side: calls onEvent for each line as it arrives. */
export async function readNdjson(response: Response, onEvent: (event: ProgressEvent) => void): Promise<void> {
  if (!response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let newline = buffer.indexOf("\n");
    while (newline !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) onEvent(JSON.parse(line) as ProgressEvent);
      newline = buffer.indexOf("\n");
    }
  }
  if (buffer.trim()) onEvent(JSON.parse(buffer) as ProgressEvent);
}
