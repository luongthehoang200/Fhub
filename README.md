# Fhub

[![test](https://github.com/luongthehoang200/Fhub/actions/workflows/test.yml/badge.svg)](https://github.com/luongthehoang200/Fhub/actions/workflows/test.yml)

Fhub is a financial research platform built around **agentic AI**. A LangGraph
research agent plans a question, runs sub-researchers in parallel, computes risk
statistics in code, and fact-checks its own report before you see it. A portfolio
agent proposes paper trades and **waits for your approval** before anything runs.
All tools the agents use are published as an **MCP server**, so Claude Desktop,
Cursor or any MCP client can use the same market data, backtests and filings search.

Vue 3 · Node.js/Express · LangGraph · Model Context Protocol · MongoDB · Vitest

## What it does

| Feature | How it works |
| --- | --- |
| **Research agent** | LangGraph graph: router → planner → parallel researchers (`Send`) → deterministic quant node → writer → grounding verifier. Ungrounded drafts are sent back with the exact unsupported figures. Progress streams to the UI over SSE. |
| **Portfolio agent (human in the loop)** | Loads your paper portfolio and goals, computes risk, proposes orders. For allocation requests ("60% SPY, 40% BND") the model only chooses target weights and code computes the share counts. Risk limits are checked in code, then the graph pauses with `interrupt()` until you approve, edit or reject. Every proposal, decision and fill is in an audit log you can view. |
| **MCP server** | 14 tools (quotes, history, fundamentals, news, backtests, risk, SEC filings, portfolio, goals, transactions, rebalance planning, paper orders) over Streamable HTTP at `/mcp` and over stdio. Personal access tokens with `read` / `trade` scopes. |
| **Market data gateway** | Finnhub → Polygon → Alpha Vantage (stocks) and Binance → CoinGecko (crypto) with a circuit breaker, cache, MongoDB bar store refreshed by a nightly job, and provenance (`source`, `fetchedAt`) on every result. |
| **Quant engine** | BigNumber backtester (buy-and-hold, DCA, SMA crossover, take-profit / stop-loss) and risk metrics (drawdown periods, VaR/CVaR, Sharpe, Sortino, correlation). The LLM never does arithmetic. |
| **SEC filings retrieval** | EDGAR client, section-aware chunking, BM25 plus optional embeddings fused with reciprocal rank fusion. Chunks and embeddings are stored in MongoDB, so each filing is fetched and embedded once. |
| **Paper trading** | Orders fill at the server's price (never the client's), with position and order-size limits. The simulator page reads cash, holdings and unrealized P/L from the server's portfolio snapshot and shows the server's reason when an order is rejected. |
| **Goals** | Savings goals with Zod-validated create, edit and delete, and atomic contributions (`$inc`) that mark a goal achieved when it reaches the target. Income and expenses keep a server-side running balance. |
| **FinBud chat** | One routing call per message returns the language, an intent from a fixed list (price, chart, expense, buy, quiz, ...) and Zod-validated arguments; typed `#commands` skip the model. Fixed replies are localized in code, expenses are saved with a server-side running balance, and every model answer is sanitized before it is rendered. |
| Also | Vietnamese market data, simulators, calculators, FinCoin rewards, community threads, Plaid bank linking. |

## Architecture

```mermaid
flowchart LR
  UI[Vue app] -- SSE --> AG[Agent API]
  UI -- REST --> API[Express API]
  CD[Claude Desktop / Cursor] -- MCP --> MCP[MCP server]
  AG --> RG[Research graph]
  AG --> PG[Portfolio graph]
  RG -- in-process MCP client --> MCP
  PG -- in-process MCP client --> MCP
  PG -- after approval --> PT[Paper trading + guardrails]
  MCP --> GW[Market data gateway]
  MCP --> Q[Quant engine]
  MCP --> F[SEC filings retrieval]
  GW --> V[(Finnhub / Polygon / Alpha Vantage / Binance / CoinGecko)]
  RG & PG -- checkpoints --> DB[(MongoDB)]
  API --> DB
```

The agents load their tools **through an MCP client**, so the in-app agents and
external MCP clients use one tool layer with the same per-user authorization.
More detail, including the main design decisions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start

```bash
git clone https://github.com/luongthehoang200/Fhub.git && cd Fhub
npm install --legacy-peer-deps        # also installs the frontend
cp .env.example .env                  # set MONGO_URI, SESSION_SECRET and at least one LLM key
npm run dev:api                       # API + agents + MCP on http://localhost:8889
npm run client                        # Vue app on http://localhost:8080
```

Set `VUE_APP_DEPLOY_URL=http://localhost:8889` in `frontend/.env` so the app talks
to the local API.

## Use Fhub from Claude Desktop (MCP)

Create a token on the **AI Agents → MCP access** page, then either connect over HTTP:

```json
{
  "mcpServers": {
    "fhub": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://<your-api-host>/mcp", "--header", "Authorization: Bearer fhub_pat_..."]
    }
  }
}
```

or run it locally over stdio (`npm run mcp`):

```json
{
  "mcpServers": {
    "fhub": {
      "command": "node",
      "args": ["/path/to/Fhub/backend/src/mcp/stdio.js"],
      "env": { "MONGO_URI": "...", "FHUB_MCP_TOKEN": "fhub_pat_...", "FINNHUB_API_KEY": "..." }
    }
  }
}
```

Without a token only the public market-data tools are available.

## Testing and evals

```bash
npm test                     # 136 backend tests: MongoDB in memory, scripted LLM, no API keys
cd frontend && npx vitest run # 48 frontend unit tests
npm run e2e                  # browser tests of the real app (Playwright; run `npx playwright install chromium` once)
npm run evals                # 42 research-agent eval cases against a real model (needs an LLM key)
npm run evals:retrieval      # filing-search quality: recall@1, recall@3, MRR
npm run evals:routing        # chat routing: intent, language and argument accuracy on 34 cases (needs an LLM key)
```

The backend suite covers authentication and ownership rules, FinCoin rewards,
the vendor relay, Plaid token handling, paper trading, the market gateway, the quant
engine, grounding, filings retrieval, the MCP server (in memory and over HTTP with
tokens), both agent graphs, the agent API and the chat router.

`npm run evals` runs the research agent on [a fixed dataset](backend/evals/dataset.json)
(42 cases in English and Vietnamese) with fixed market data and a synthetic 10-K, and
scores tool choice, required and forbidden content (including prompt-injection
probes in the news), grounding, latency and tokens.
It writes `backend/evals/results/latest.md`.

`npm run e2e` builds the Vue app and drives it in Chromium against the real API
(in-memory MongoDB, scripted LLM, fixed market data): sign-in, a research run with
its fact-check badge and citations, a portfolio proposal through approval to the
fill and the audit log, MCP token creation and revocation, and the chat: a
signed-out visitor, a general answer with a follow-up, two expenses with a running
balance, a price with its chart, and a `#buy` command opening the simulator.

CI runs unit, end-to-end and build checks on every push. The evals run weekly when
an `ANTHROPIC_API_KEY` secret is set, and on demand.

## Environment variables

See [.env.example](.env.example). The server refuses to start in production
without `MONGO_URI` and a `SESSION_SECRET` of 32+ characters. Also set
`FRONTEND_URL` and `CLIENT_ORIGINS` to your domains. All AI and
market-data keys live on the server. The frontend bundle contains none, apart
from the Google Maps browser key, which must be restricted by HTTP referrer.

## Deployment

- **API, agents, MCP and the nightly price sync:** Render, from [`render.yaml`](render.yaml)
  (New → Blueprint). Agent runs stream for up to a minute over SSE, which serverless
  functions cut off.
- **Frontend:** Netlify (`netlify.toml`).

Step-by-step guide, including the custom-domain step that keeps sign-in working in
Safari: [docs/DEPLOY.md](docs/DEPLOY.md).

## Project structure

```text
backend/
  src/
    app.js, server.js        one Express app for the server and the Netlify function
    agents/                  LangGraph research + portfolio graphs, SSE API, checkpointing
    mcp/                     MCP tool registry, server, HTTP + stdio transports, tokens
    modules/market/          data gateway, providers, circuit breaker, bar store, key relay
    modules/llm/             provider-agnostic chat models, token budget, /api/llm
    modules/assistant/       chat intent router (/api/assistant/route) and web search
    modules/filings/         SEC EDGAR client and hybrid retrieval
    modules/paper/           paper trading, guardrails, audit log
    quant/                   backtester, risk metrics, rebalance planner
    jobs/                    nightly price sync (npm run jobs:sync-bars)
    middleware/, lib/, config/
  Endpoints/                 REST routes (auth, users, chat, goals, market, ...)
  Database_Schema/           Mongoose models
  tests/                     Vitest + supertest + mongodb-memory-server
  evals/                     agent, retrieval and chat-routing evals, datasets, fixtures
frontend/src/
  views/Agents/AgentsPage.vue  research timeline, approval card, MCP tokens
  components/ChatPage/chat/    chat intent handlers, localized replies, escaped tables
  utils/safeHtml.js            DOMPurify for everything rendered with v-html
  services/serverAI.js         all AI calls via the backend
  services/vendorApi.js        all vendor market data via the backend relay
docs/                        architecture, deployment guide, roadmap
```

## License

MIT
