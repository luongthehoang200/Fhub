# Fhub roadmap

Status of the plan that turned Fhub from a broad feature set into an agentic
financial research platform. "Done" means built and covered by tests.

## Done

**Phase 0: Security foundation**
- Login and ownership checks on every user-scoped route; admin-only bulk and seed routes
- Zod validation, an allowlist of user-updatable fields, central error handler, leveled logger
- Passwords hashed on every update path; hashes and secrets removed from JSON responses
- Server-defined FinCoin rewards with idempotency; atomic spending
- Plaid tokens encrypted per user; allowlisted relay instead of an open proxy
- Sessions fixed; all AI and vendor API keys moved out of the browser bundle

**Phase 1: Market data gateway.** Provider fallback, circuit breaker, cache, MongoDB bar store, provenance, key-holding relay, nightly price sync job.

**Phase 2: MCP server.** 14 tools, a resource and a prompt; Streamable HTTP with hashed personal access tokens and scopes; stdio; token management UI.

**Phase 3: LangGraph research agent.** Router, planner, parallel researchers, deterministic quant node, writer, grounding verifier with a revision loop, SSE streaming, MongoDB checkpointing, run history.

**Phase 4: Retrieval over SEC filings.** EDGAR client, section-aware chunking, BM25 + embeddings with RRF, chunks and embeddings stored in MongoDB, retrieval eval (recall@k, MRR).

**Phase 5: Paper-trading agent with human in the loop.** Proposals, rebalancing to target weights computed in code, guardrails checked in sequence, `interrupt()` approval with editable orders, re-check at fill time, audit log with a UI.

**Phase 6: Evals and CI.** 136 backend tests, 48 frontend unit tests, Playwright end-to-end tests of the Agents page, the chat, the stock simulator and the goals page, production build and bundle secret scan in CI; 42-case agent eval set (English and Vietnamese, filings, injection probes) run weekly when an API key secret is set.

**Chat rework.** One routing call with typed, Zod-validated intents instead of three model calls and substring matching; handlers split out of the chat component and unit-tested; expenses saved with a server-side running balance; real web search instead of mock sources; DOMPurify on every `v-html`; 34-case routing eval. Free-text answers stream token by token over SSE (`/api/llm/chat/stream`) into a live message, with a browser test that watches them arrive.

**Simulator and goals.** Browser tests for both pages found that neither worked: goals were never saved (mismatched modal events, a cookie-less `fetch`, extra fields the old validator rejected), the simulator's Portfolio and Quiz tabs never loaded, notifications called a `$notify` that was never installed, and the search box crashed when cleared. Goals moved to a Zod-validated module with atomic contributions; the simulator now reads the server's portfolio snapshot, its logic lives in tested modules, and it shows no made-up data when a call fails. Also: nine components used Vue 2's `beforeDestroy`, which Vue 3 never calls.

**Phase 7: Ship (code side).** README, architecture notes, deployment guide, `render.yaml` Blueprint, `.env.example`.

## Needs the owner's accounts

- [ ] Deploy with `render.yaml` and Netlify ([DEPLOY.md](DEPLOY.md))
- [ ] Rotate every key that was ever in a `VUE_APP_*` variable
- [ ] Run `npm run evals` and `npm run evals:routing` with a real model and record the baselines in the README
- [ ] Record a 2-minute demo: research run with citations, approval flow, Claude Desktop using the MCP server

## Ideas for later

- Cross-encoder reranking for filings; hybrid retrieval scores from the eval with embeddings
- Redis for rate limits, token budgets and the cache, once there is more than one API instance
- Move the stock simulator's 1,800 lines of CSS into a shared stylesheet
- Pass-rate trend chart from the weekly eval artifacts
