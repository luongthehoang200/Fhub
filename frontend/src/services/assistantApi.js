// Client for the chat assistant's backend (/api/assistant) and the services its
// intent handlers use. Everything goes through Fhub's API: no keys in the browser.
import api from "@/utils/api";
import { market, vendorFetchJson } from "@/services/vendorApi";

/** One call: { intent, language, languageCode, symbol?, quantity?, amount?, ..., title? } */
export async function routeMessage(message, { wantTitle = false } = {}) {
  const { data } = await api.post("/api/assistant/route", { message, wantTitle });
  return data;
}

/** Web results for an answer; empty when the server has no search provider. */
export async function searchWeb(q) {
  const { data } = await api.get("/api/assistant/search", { params: { q } });
  return data?.sources || [];
}

/** The services object the intent handlers expect (see chat/intentHandlers.js). */
export function chatServices({ userId, onTransaction } = {}) {
  return {
    async quote(symbol) {
      const q = await market.quote(symbol);
      return { price: q?.data?.price ?? q?.price, source: q?.provenance?.source };
    },
    async coins() {
      const res = await vendorFetchJson("coinranking", "coins", { timePeriod: "7d" });
      return res?.data?.coins || [];
    },
    async saveTransaction({ description, amount, type, category }) {
      // The server carries the running balance forward.
      const { data } = await api.post("/transactions", { description, amount, type, category, date: new Date().toISOString() });
      onTransaction?.(data);
      return data;
    },
    async analyzePortfolio() {
      const { data } = await api.get(`/chats/analyze-portfolio/${encodeURIComponent(userId)}`);
      return data?.analysis;
    },
    async search(term) {
      return { sources: await searchWeb(term), videos: [], questions: [] };
    },
  };
}
