import axios from "axios";
import { env } from "../../config/env.js";

// Keyed relay for the existing Vue components that call vendor APIs directly.
// The browser calls /api/market/relay/<provider>/<path>?<params>; the server adds
// the API key. Only these hosts are reachable, only with GET.
export const RELAY_PROVIDERS = {
  alphavantage: { base: "https://www.alphavantage.co", key: () => env.alphaVantageKey, inject: (k) => ({ params: { apikey: k } }) },
  finnhub: { base: "https://finnhub.io/api/v1", key: () => env.finnhubKey, inject: (k) => ({ params: { token: k } }) },
  polygon: { base: "https://api.polygon.io", key: () => env.polygonKey, inject: (k) => ({ params: { apiKey: k } }) },
  stockdata: { base: "https://api.stockdata.org/v1", key: () => env.stockDataKey, inject: (k) => ({ params: { api_token: k } }) },
  coinranking: { base: "https://api.coinranking.com/v2", key: () => env.coinrankingKey, inject: (k) => ({ headers: { "x-access-token": k } }) },
  zillow: {
    base: "https://zillow-com1.p.rapidapi.com",
    key: () => env.rapidApiKey,
    inject: (k) => ({ headers: { "X-RapidAPI-Key": k, "X-RapidAPI-Host": "zillow-com1.p.rapidapi.com" } }),
  },
};

// Client-supplied key params are dropped; the server's key always wins.
const KEY_PARAMS = new Set(["apikey", "token", "apiKey", "api_token", "key"]);

/** Builds the upstream request, or returns null when the path/provider is not allowed. */
export function buildRelayRequest(provider, path, query = {}) {
  const cfg = RELAY_PROVIDERS[provider];
  if (!cfg) return null;
  const raw = String(path || "");
  if (raw.includes("..") || raw.includes("\\") || raw.includes("//") || /^\/?[a-z]+:/i.test(raw)) return null;
  const clean = raw.replace(/^\/+/, "");
  const url = new URL(`${cfg.base}/${clean}`);
  if (!url.href.startsWith(`${cfg.base}/`)) return null;

  const params = {};
  for (const [k, v] of Object.entries(query)) {
    if (!KEY_PARAMS.has(k) && (typeof v === "string" || typeof v === "number")) params[k] = v;
  }
  const key = cfg.key();
  const injected = key ? cfg.inject(key) : {};
  return {
    url: url.href,
    params: { ...params, ...(injected.params || {}) },
    headers: { Accept: "application/json", ...(injected.headers || {}) },
    configured: Boolean(key),
  };
}

export async function relay(provider, path, query, http = axios) {
  const req = buildRelayRequest(provider, path, query);
  if (!req) return { status: 400, body: { error: "This provider or path is not allowed." } };
  if (!req.configured) return { status: 503, body: { error: `${provider} is not configured on the server.` } };
  try {
    const res = await http.get(req.url, {
      params: req.params,
      headers: req.headers,
      timeout: 8000,
      maxRedirects: 0,
      maxContentLength: 10 * 1024 * 1024,
    });
    return { status: 200, body: res.data };
  } catch (err) {
    const status = err.response?.status;
    return { status: status && status < 500 ? status : 502, body: { error: "Upstream request failed." } };
  }
}
