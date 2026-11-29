# Fhub

Fhub is a full-stack financial intelligence platform with AI-assisted market research, portfolio management, trading simulations, Vietnamese market data, financial calculators, and community features.

The project uses a Vue 3 frontend and an Express/Netlify Functions backend backed by MongoDB, Passport authentication, Socket.IO, and multiple market, AI, and banking integrations.

## Features

- **AI financial chat** — Multi-provider chat, deep research, P/E analysis, stock-focused workflows, and market tools.
- **Market dashboard** — Stocks, cryptocurrencies, news, real estate data, charts, and Vietnamese market information.
- **Portfolio and goals** — Track holdings, transactions, financial goals, and portfolio performance.
- **Trading simulators** — Paper trading, stock simulator, crypto tools, and quant/multiplier simulations.
- **Investor research** — Super-investor profiles, fund letters, filings, and institutional data.
- **Financial planning** — Investment, mortgage, and other financial calculators.
- **Community** — Threads, chat history, articles, notifications, and user profiles.
- **Bank integration** — Optional Plaid account and transaction integration.
- **Data automation** — Scheduled jobs and scrapers for market and macroeconomic data.

## Technology Stack

| Area | Technology |
| --- | --- |
| Frontend | Vue 3, Vue Router, Vuex, Bootstrap, Chart.js, ApexCharts, CanvasJS |
| Backend | Node.js, Express, Serverless HTTP |
| Database | MongoDB, Mongoose |
| Authentication | Passport (Local and Google OAuth), Express sessions |
| Real-time | Socket.IO |
| AI and search | OpenAI, Gemini, Groq, DeepSeek, LangChain, Serper/Brave |
| Deployment | Netlify Functions, Netlify CLI |
| Testing | Vitest, jsdom |

## Project Structure

```text
.
├── frontend/src
│   ├── components/       # Reusable Vue components
│   ├── views/            # Application pages
│   ├── router/           # Vue Router configuration
│   ├── store/            # Vuex state modules
│   ├── services/         # API and external-service clients
│   └── utils/            # Shared frontend utilities
├── backend
│   ├── Endpoints/        # Express route groups
│   ├── Database_Schema/  # Mongoose models
│   ├── Passport/         # Authentication configuration
│   ├── functions/        # Netlify functions, scrapers, cron jobs
│   ├── middleware/       # Backend middleware
│   └── utils/            # Shared backend utilities
├── netlify.toml          # Netlify build and function configuration
└── package.json          # Root scripts and dependencies
```

## Prerequisites

- Node.js 20 or later
- npm (the repository also declares Yarn 1.22.22)
- MongoDB instance (MongoDB Atlas or local MongoDB)
- API keys for the integrations you intend to use

## Installation

From the project root:

```bash
npm install
```

The root `postinstall` script installs the frontend dependencies.

For a Yarn-based setup:

```bash
corepack enable
yarn install
yarn client:dev
```

## Environment Variables

Create a `.env` file in the project root. Values marked as required are needed for the corresponding core feature.

| Variable | Purpose |
| --- | --- |
| `MONGO_URI` | MongoDB connection string |
| `SESSION_SECRET` | Express session signing secret |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |
| `GOOGLE_REDIRECT_URI` | Optional Google OAuth callback URL |
| `VUE_APP_DEPLOY_URL` | Backend/API base URL used by the frontend |
| `VUE_APP_GEMINI_API_KEY` / `GEMINI_API_KEY` | Gemini AI access |
| `VUE_APP_OPENAI_API_KEY` | OpenAI access |
| `GROQ_API_KEY` | Groq AI access |
| `VUE_APP_DEEPSEEK_API_KEY` | DeepSeek AI access |
| `VUE_APP_SERPER_API_KEY` / `VUE_APP_BRAVE_SEARCH_API_KEY` | Web search providers |
| `VUE_APP_NEWS_API_KEY` | News API access |
| `ALPHA_VANTAGE_API_KEY` / `VUE_APP_ALPHA_VANTAGE_KEY` | Alpha Vantage market data |
| `VUE_APP_STOCK_KEY` / `VUE_APP_STOCK_API_KEY` / `VUE_APP_STOCK_API_KEY_FINNHUB` | Stock market providers |
| `VUE_APP_STOCK_API_KEY_POLYGON` | Polygon market data |
| `VUE_APP_COINRANKING_KEY` | Coinranking cryptocurrency data |
| `VUE_APP_BINANCE_API_KEY` | Binance integration |
| `VUE_APP_REAL_ESTATE_KEY` | Real-estate market data |
| `VUE_APP_GOOGLE_MAPS_API_KEY` | Google Maps frontend integration |
| `PLAID_CLIENT_ID` / `PLAID_SECRET` | Plaid banking integration |
| `PLAID_ENV` | Plaid environment, defaults to `sandbox` |
| `QDRANT_CLOUD_URL` / `QDRANT_APIKEY` | Optional vector database integration |
| `RAG_API_BASE_URL` | Optional RAG service endpoint |

Keep API keys and database credentials out of source control. The repository ignores `.env*` files.

## Running Locally

### Full Netlify development environment

```bash
npm run dev
```

This runs the Vue CLI frontend and Netlify Functions through Netlify Dev, generally on port `8888`.

### Frontend only

```bash
npm run client:dev
```

The Vue development server normally runs on port `8080`.

### Backend server

```bash
npm start
```

`npm start` uses Nodemon and starts `backend/functions/server.mjs`. The backend listens on port `8889` unless `PORT` is set.

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Run the complete app through Netlify Dev |
| `npm run client` | Start the Vue frontend |
| `npm run client:dev` | Start the frontend without Vue ESLint plugin |
| `npm start` | Start the backend with Nodemon |
| `npm run netlify:build` | Build the Vue frontend for Netlify |
| `npm run optimize` | Run the bundle optimization script |
| `npm run clean` | Clear caches and run optimization |
| `npm run analyze-bundle` | Inspect the frontend Webpack bundle |
| `npm run seeding` | Run the stock seeding utility |
| `npm run install:python-deps` | Install Python dependencies |

Frontend tests can be run with:

```bash
cd frontend
npm test
```

## Deployment

The repository is configured for Netlify:

- Frontend publish directory: `frontend/dist`
- Serverless functions directory: `backend/functions`
- Node.js version: `20`
- Build command: `npm install && npm run netlify:build`

Deploy the repository through Netlify or the Netlify CLI, and configure the required environment variables in the Netlify dashboard.

## API Overview

The backend exposes grouped routes for authentication, users, notifications, chats, stocks, portfolios, transactions, goals, crypto, Plaid, news, articles, super investors, Vietnamese market data, P/E analysis, and AI workflows.

In Netlify deployments, routes are available under:

```text
/.netlify/functions/server
```

For local Express development, route prefixes are available directly at `/` unless a route defines its own namespace.

## Contributing

1. Create a feature branch.
2. Keep frontend and backend changes focused and consistent.
3. Do not commit `.env` files or credentials.
4. Add or update tests for meaningful behavior changes.
5. Run frontend tests and verify the production build before submitting.

## License

MIT. See `package.json` for license metadata.
