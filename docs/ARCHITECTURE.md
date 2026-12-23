# Fhub architecture

This document explains how Fhub's agentic layer is built and why. Code paths are
relative to `backend/src/`.

## 1. One tool layer, two consumers

Every capability an AI may use is defined once in `mcp/tools.js`: name, Zod input
schema, access level and handler. The list is served two ways:

- **External MCP clients** (Claude Desktop, Cursor) connect over Streamable HTTP at
  `/mcp` (`mcp/mcp.routes.js`) or over stdio (`mcp/stdio.js`).
- **Fhub's own agents** connect to the same server in process through an MCP client
  and `InMemoryTransport`, then load the tools with `@langchain/mcp-adapters`
  (`agents/shared/mcpTools.js`).

So a tool behaves identically for both, and authorization lives in one place.
Identity (`userId`) and scopes are fixed when the server instance is created, and
tools never take a `userId` argument, so a model cannot ask for another user's data.

| Access | Tools | Who gets them |
| --- | --- | --- |
| public | quotes, history, fundamentals, news, symbol search, backtest, risk, filings | everyone |
| user | portfolio, goals, transactions, rebalance planning | a signed-in user or a `read` token |
| write | `place_paper_order` | only a token with the `trade` scope. In-app agents never get it: trades go through the approval step |

Text written by third parties (news, filings) comes back wrapped as
`untrusted_content` with a note telling the model to treat it as data. The eval set
includes a news item that tries to inject an instruction.

## 2. Research agent (`agents/research/graph.js`)

```mermaid
flowchart LR
  S((start)) --> R[router]
  R -- quick --> Q[quick: tool loop]
  R -- deep --> P[planner]
  P -- Send x N --> RS[researcher]
  RS --> QU[quant: compute_risk in code]
  QU --> W[writer]
  W --> V{verifier}
  Q --> V
  V -- grounded or max revisions --> E((end))
  V -- unsupported figures --> W
```

- **Router.** A fast-tier model classifies the question and extracts tickers. If it
  returns invalid JSON, a fallback route is used, so a bad output never crashes a run.
- **Planner + `Send` fan-out.** The question is split into 2–4 sub-tasks that run in
  parallel. Each researcher runs a bounded tool-calling loop
  (`agents/shared/toolLoop.js`: at most N model turns, then one forced final answer
  without tools) and records every call as evidence.
- **Quant node.** Risk statistics for the tickers are computed by code
  (`quant/metrics.js`), not estimated by the model.
- **Writer.** A strong-tier model writes from a numbered evidence list and cites
  `[n]`.
- **Verifier (`agents/shared/grounding.js`).** A deterministic check: every figure in
  the draft (prices, percentages, multiples) must match a number in the tool outputs,
  allowing for rounding and for fraction-to-percent conversion (0.184 ↔ 18.4%), and
  every `[n]` must exist. Failures go back to the writer with the exact unsupported
  figures, up to `maxRevisions`. No LLM-as-judge is involved, so the check is cheap,
  reproducible and testable.

Progress events (`config.writer`) stream to the browser over SSE: steps, plan, tool
calls and verification results.

## 3. Portfolio agent: human in the loop (`agents/portfolio/graph.js`)

`load → analyze → propose → guard → approve (interrupt) → execute`

- `guard` runs `modules/paper/guardrails.js`: maximum order value, maximum position
  weight, maximum orders per batch, enough cash or shares, and a valid server-side
  price. Symbols not yet held are priced with a fresh quote.
- For allocation requests the model returns target weights instead of orders, and
  `quant/rebalance.js` computes the orders: sells first, buys limited by cash, whole
  shares. The model chooses the intent and code does the arithmetic. The same
  planner is available to MCP clients as `plan_rebalance`.
- The guard checks orders **in sequence**, applying each allowed order to a copy of
  the account. A buy paid for by an earlier sell in the same batch is therefore
  judged the way it will execute.
- `approve` calls `interrupt()`. The graph state is checkpointed (MongoDB in
  production) and the HTTP request ends. The user's decision arrives later on
  another request (`POST /api/agents/portfolio/:threadId/decision`) and resumes the
  same thread with `Command({ resume })`. A thread can be decided only once, and only
  by its owner.
- `execute` calls `executePaperOrder`, which **checks the guardrails again** and fills
  at the server's price. An order the user edited cannot get around the limits.
- Proposals, approvals, rejections and fills are written to an audit log.

## 4. Market data gateway (`modules/market/`)

- Providers are tried in order per asset class: Finnhub → Polygon → Alpha Vantage
  for stocks, Binance → CoinGecko for crypto.
- A circuit breaker per provider skips a failing vendor for a cooldown period.
  Results are cached, and history is stored in MongoDB so repeated backtests don't
  spend vendor quota.
- Every result carries provenance: `{ source, fetchedAt, cached }`. Agents cite it, and
  the UI shows it next to each source.
- Old components that called vendors directly now go through a **key-holding relay**
  (`relay.js`): an allowlist of hosts, GET only, client-supplied key parameters dropped.

## 5. Stored data that saves vendor calls

- **Daily bars:** `jobs/syncBars.js` refreshes the last 30 days for the default
  watchlist plus every symbol held in a paper portfolio. It runs as a Render cron job
  on weekdays after the US close. Agent runs and backtests then read MongoDB.
- **Filing passages:** each filing is fetched and chunked once and saved
  (`modules/filings/filingChunk.model.js`). A chunk's embedding is computed the
  first time it becomes a search candidate, then reused, so embedding cost grows
  with the passages actually searched, not with filing size.
- **Retrieval eval:** `evals/retrieval.js` scores section-level recall@1, recall@3
  and MRR on a synthetic 10-K with labelled questions. The BM25 baseline (about 69%
  recall@1, 94% recall@3) misses paraphrases such as "import duties" for "tariffs",
  which is what the embedding stage is there to fix. A test keeps that baseline from
  getting worse.

## 6. Money math

Backtests and paper fills use `bignumber.js`. A 30% take-profit triggers at exactly
130, not at 129.99999999. Tests check results against figures worked out by hand
(`tests/quant.test.js`).

## 7. Security model

| Threat | Mitigation |
| --- | --- |
| API keys in the browser bundle | All AI and vendor calls go through `/api/llm` and `/api/market/relay`. CI greps the bundle for keys. |
| Reading or changing another user's data | `isOwnerOrAdmin` / `canAccess` on every user-scoped route; ownership checked on the stored record, not the URL. |
| Privilege escalation through profile updates | Zod allowlist of updatable fields; sign-up always creates `user`. |
| Password hash leaks | `toJSON` transform strips hashes and secrets; passwords hashed on every update path. |
| Client-chosen rewards or prices | FinCoin rewards are defined on the server with idempotency keys; paper orders use the server's price. |
| Open proxy / SSRF | Host allowlist, https only, GET only, no forwarded headers. |
| CSRF through MCP | `/mcp` ignores cookies; it uses bearer tokens only. |
| Token theft from the database | MCP tokens stored as SHA-256 hashes; Plaid tokens encrypted with AES-256-GCM. |
| Runaway agent cost | Per-user daily token budget, rate limits, bounded tool loops and revision counts, recursion limit. |
| Prompt injection | Third-party text marked untrusted; write tools withheld from agents; trades need human approval and guardrails in code. |
| Script injection through model output | Answers can be steered by web pages, so everything rendered with `v-html` goes through DOMPurify (`utils/safeHtml.js`); third-party table data is escaped when the HTML is built. |

## 8. Chat routing (`modules/assistant/`)

The FinBud chat used to make three model calls in a row before answering
(detect the language, name the thread, classify the message into a `#command`),
then dispatch by substring-matching the model's text. It also sent fixed replies
back to the model to translate them.

Now one call to `POST /api/assistant/route` returns
`{ language, languageCode, intent, symbol?, quantity?, amount?, category?, title? }`.
The intent is one of a fixed list, and the arguments are validated with Zod
(`intents.js`). Invalid fields are dropped rather than failing the whole route, and
an intent missing what it needs (a buy with no quantity) is marked `missing`, so the
client asks instead of guessing. Messages that start with a known `#command` are
parsed without a model call. On the client, each intent has a handler in
`components/ChatPage/chat/intentHandlers.js` that receives a small context object
(services, `push`, `say`), so the handlers are unit-tested without mounting the
1,700-line component. Fixed replies come from an English/Vietnamese table and are
translated only for other languages.

For a price question this means one model call instead of five: the old flow made
three before dispatch, one to translate the reply and one for a follow-up
suggestion. `npm run evals:routing` measures intent, language and argument accuracy
on 34 labelled messages.

**Streaming answers.** Free-text answers (general questions, definitions, search
and RAG answers) stream from `POST /api/llm/chat/stream` as Server-Sent Events:
`delta {text}` for each piece, then `done {text}` with the whole answer, or
`error {message}`. Login, validation and the token budget are checked before the
stream opens, so those failures are ordinary JSON errors with a status code. The
model call gets an `AbortSignal` tied to the connection, so closing the tab stops
generation, and the tokens used up to that point still count. On the client, the
first piece replaces the thinking dots with a live bubble; the chat is saved only
after `done`, so a thread never stores half an answer. Switching threads or
leaving the page aborts the stream. If streaming fails before any text arrives for
a reason other than login, budget or "no AI configured" (a proxy that buffers or
blocks SSE, say), the handler falls back to one ordinary call. Quiz generation
still uses one JSON call, since half a JSON object is not useful to show.

## 9. Testing strategy

- **Deterministic agent tests.** `tests/helpers/fakes.js` provides `ScriptedChatModel`,
  a LangChain chat model driven by a script, and a fixed market gateway. Graph tests
  check routing, the parallel fan-out, the revision loop, interrupt and resume, and
  guardrail blocking without network calls.
- **Real infrastructure where it matters.** MCP over HTTP is tested with the real MCP
  client against a listening server. MongoDB runs in memory as a replica set.
- **MongoDB checkpointer.** A test pauses a portfolio run on one saver instance
  and resumes it from a fresh one, against a real MongoDB, as after a restart. The
  saver bundles MongoDB driver v7 while Mongoose uses v6, so it gets its own client
  (`agents/runtime.js`). The browser tests caught this before any deployment did.
- **End-to-end** (`e2e/`, Playwright) drives the built Vue app against the real API.
- **Evals** (`backend/evals/`) measure what unit tests can't: whether a real model
  chooses the right tools, stays grounded and ignores injected instructions.

## 10. Deployment notes

- Agent runs stream for 10–60 seconds, so deploy the API as a long-running Node
  server (`npm start`, defined in `render.yaml`). The Netlify function adapter serves
  the REST API only. See [DEPLOY.md](DEPLOY.md).
- LangGraph checkpoints use the same MongoDB connection
  (`@langchain/langgraph-checkpoint-mongodb`), so any server instance can resume a
  paused run.
- Rate limits and the token budget are kept in memory. With several instances, move
  them to Redis.
- LangChain tracing can be turned on without code changes by setting
  `LANGSMITH_TRACING=true` and `LANGSMITH_API_KEY`.
