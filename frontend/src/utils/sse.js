import { API_BASE_URL } from "@/utils/api";

/**
 * Reads a Server-Sent Events body from fetch() and calls onEvent(event, data)
 * for each complete `event:` / `data:` block, even when a block arrives split
 * across network chunks. EventSource only supports GET, so POST streams are
 * read this way.
 */
export async function readSse(body, onEvent) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const flush = () => {
    let idx;
    while ((idx = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const event = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (event && data !== undefined) onEvent(event, JSON.parse(data));
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    flush();
  }
  buffer += decoder.decode();
  flush();
}

/** POSTs JSON to the API and streams the SSE reply. Non-2xx answers throw with the server's message. */
export async function postSse(path, body, onEvent, signal) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    let message = `Request failed (${res.status})`;
    try {
      message = (await res.json()).message || message;
    } catch {
      // not JSON
    }
    const error = new Error(message);
    error.status = res.status;
    throw error;
  }
  await readSse(res.body, onEvent);
}
