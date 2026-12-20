// Market-data vendors (Alpha Vantage, Finnhub, Polygon, StockData, Coinranking,
// Zillow) are reached through Fhub's backend relay, which adds the API key.
// The browser never sees vendor keys.
import api, { API_BASE_URL } from "@/utils/api";

/** Base URL of the relay: `${VENDOR_RELAY}/alphavantage/query?function=...` */
export const VENDOR_RELAY = `${API_BASE_URL}/api/market/relay`;

/** Full URL of a relayed vendor endpoint, e.g. vendorUrl("alphavantage", "query"). */
export const vendorUrl = (provider, path = "") => `${API_BASE_URL}/api/market/relay/${provider}/${String(path).replace(/^\/+/, "")}`;

/** GET a vendor endpoint through the relay; returns the parsed JSON body. */
export async function vendorGet(provider, path, params = {}) {
  const { data } = await api.get(`/api/market/relay/${provider}/${String(path).replace(/^\/+/, "")}`, { params });
  return data;
}

/** fetch()-style helper for components that used fetch with a vendor URL. */
export async function vendorFetchJson(provider, path, params = {}) {
  return vendorGet(provider, path, params);
}

/** Fhub's own normalized market data (provider fallback, cache, provenance). */
export const market = {
  quote: (symbol) => api.get(`/api/market/quote/${encodeURIComponent(symbol)}`).then((r) => r.data),
  history: (symbol, params = {}) => api.get(`/api/market/history/${encodeURIComponent(symbol)}`, { params }).then((r) => r.data),
  fundamentals: (symbol) => api.get(`/api/market/fundamentals/${encodeURIComponent(symbol)}`).then((r) => r.data),
  news: (symbol, params = {}) => api.get(`/api/market/news/${encodeURIComponent(symbol)}`, { params }).then((r) => r.data),
  search: (q) => api.get(`/api/market/search`, { params: { q } }).then((r) => r.data),
};
