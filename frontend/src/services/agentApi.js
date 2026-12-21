// Client for Fhub's LangGraph agents (/api/agents) and MCP tokens (/mcp/tokens).
import api, { API_BASE_URL } from "@/utils/api";

/**
 * POSTs to an agent endpoint and reads the Server-Sent Events stream.
 * EventSource only supports GET, so this parses the stream from fetch().
 * @param {string} path e.g. "/api/agents/research"
 * @param {object} body
 * @param {(event: string, data: any) => void} onEvent
 * @param {AbortSignal} [signal]
 */
export async function streamAgent(path, body, onEvent, signal) {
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
    throw new Error(message);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const event = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (event && data !== undefined) onEvent(event, JSON.parse(data));
    }
  }
}

export const agentApi = {
  decide: (threadId, decision) => api.post(`/api/agents/portfolio/${encodeURIComponent(threadId)}/decision`, decision).then((r) => r.data),
  runs: () => api.get("/api/agents/runs").then((r) => r.data),
  run: (threadId) => api.get(`/api/agents/runs/${encodeURIComponent(threadId)}`).then((r) => r.data),
  llmStatus: () => api.get("/api/llm/status").then((r) => r.data),
  audit: (params = {}) => api.get("/api/agents/audit", { params }).then((r) => r.data),
};

export const mcpApi = {
  list: () => api.get("/mcp/tokens").then((r) => r.data),
  create: (name, scopes) => api.post("/mcp/tokens", { name, scopes }).then((r) => r.data),
  revoke: (id) => api.delete(`/mcp/tokens/${id}`).then((r) => r.data),
  endpoint: () => `${API_BASE_URL}/mcp`,
};

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Minimal, safe Markdown for agent answers: the text is HTML-escaped first, then
 * headings, bold, bullet lists and [n] citations are formatted. No raw HTML or
 * links from the model are ever rendered.
 */
export function renderAnswer(text) {
  const lines = escapeHtml(text || "").split("\n");
  const out = [];
  let inList = false;
  for (const raw of lines) {
    let line = raw.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\[(\d{1,2})\]/g, '<sup class="cite" data-n="$1">[$1]</sup>');
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      if (!inList) out.push("<ul>");
      inList = true;
      out.push(`<li>${bullet[1]}</li>`);
      continue;
    }
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) out.push(`<h4>${h[2]}</h4>`);
    else if (line.trim()) out.push(`<p>${line}</p>`);
  }
  if (inList) out.push("</ul>");
  return out.join("");
}
