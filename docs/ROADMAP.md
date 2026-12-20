# Fhub roadmap

Status of the plan that turned Fhub from a broad feature set into an agentic
financial research platform. "Done" means built and covered by tests.

## Phase 0: Security foundation (done)

- Login and ownership checks on every user-scoped route; admin-only bulk and seed routes
- Zod validation, an allowlist of user-updatable fields, central error handler, leveled logger
- Passwords hashed on every update path; hashes and secrets removed from JSON responses
- Server-defined FinCoin rewards with idempotency; atomic spending
- Plaid access tokens encrypted per user; open proxy replaced by an allowlisted relay
- Sessions fixed (the `connect-mongo` import had silently fallen back to memory)
- All AI and vendor API keys moved out of the browser bundle
- One `createApp()` for the server and the Netlify function; three duplicate server files deleted

## Phase 1: Market data gateway (done)

Provider fallback, circuit breaker, cache, MongoDB bar store, provenance, key-holding relay.

## Phase 2: MCP server (done)

13 tools, a resource and a prompt; Streamable HTTP with hashed personal access
tokens and scopes; stdio for local clients; token management UI.

## Phase 3: LangGraph research agent (done)

Router, planner, parallel researchers, deterministic quant node, writer, grounding
verifier with a revision loop, SSE streaming, MongoDB checkpointing, run history.

## Phase 4: Retrieval over SEC filings (done, basic)

EDGAR client, section-aware chunking, BM25 + optional embeddings with RRF, filings
tools available to the agents.

Next:
- [ ] Persist chunks and embeddings (MongoDB Atlas Vector Search or Qdrant) instead of re-fetching per query
- [ ] Cross-encoder reranking; a retrieval eval set (recall@k on hand-labelled questions)

## Phase 5: Paper-trading agent with human in the loop (done)

Proposal, guardrails in code, `interrupt()` approval with editable orders, execution
re-checked at fill time, audit log.

Next:
- [ ] Show the audit log in the UI
- [ ] Rebalancing toward target weights from goals

## Phase 6: Evals, observability, CI (done, basic)

- 89 backend tests and frontend unit tests; production build and bundle secret scan in CI
- Eval harness with fixed market data: tool choice, grounding, required and forbidden content, injection probe, latency, tokens

Next:
- [ ] Run the evals on a schedule and track the pass rate over time
- [ ] Add LangSmith tracing to the deployment (environment variables only)
- [ ] Grow the eval set to 40+ cases, including Vietnamese-language questions

## Phase 7: Ship (in progress)

- [x] README, architecture notes, `.env.example`
- [ ] Deploy the API as a long-running service (Render or Fly.io) and the frontend on Netlify
- [ ] Rotate every key that was ever in the frontend bundle or the git history
- [ ] Record a 2-minute demo: research run with citations, approval flow, Claude Desktop using the MCP server

## Later

- Nightly job to refresh stored daily bars for watched symbols
- Redis for rate limits, token budgets and the cache once there is more than one API instance
- Split the largest Vue components (ChatComponent, StockSimulatorPage) into composables
