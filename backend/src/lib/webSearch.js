import axios from "axios";
import { env } from "../config/env.js";

// Web search used by chat and agents. Tries Brave, then Serper.
// Returns [{ title, link, snippet }]. Results are untrusted third-party text.
export async function webSearch(query, { count = 5 } = {}) {
  if (env.braveKey) {
    const { data } = await axios.get("https://api.search.brave.com/res/v1/web/search", {
      params: { q: query, count },
      headers: { "X-Subscription-Token": env.braveKey, Accept: "application/json" },
      timeout: 8000,
    });
    return (data?.web?.results || []).slice(0, count).map((r) => ({
      title: r.title,
      link: r.url,
      snippet: r.description || "",
    }));
  }
  if (env.serperKey) {
    const { data } = await axios.post(
      "https://google.serper.dev/search",
      { q: query, num: count },
      { headers: { "X-API-KEY": env.serperKey }, timeout: 8000 }
    );
    return (data?.organic || []).slice(0, count).map((r) => ({
      title: r.title,
      link: r.link,
      snippet: r.snippet || "",
    }));
  }
  return [];
}
