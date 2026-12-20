import express from "express";
import axios from "axios";
import { rateLimit } from "../../src/middleware/rateLimit.js";

// A narrow relay for public market-data endpoints that block browser CORS.
// It used to fetch ANY URL with ANY headers, which let anyone use the server to
// reach internal addresses (SSRF). Now: fixed hosts, GET only, no client headers.
const proxyRoute = express.Router();

export const ALLOWED_PROXY_HOSTS = new Set(["api.binance.com", "api.binance.us"]);

export function isAllowedProxyUrl(raw) {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && ALLOWED_PROXY_HOSTS.has(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

proxyRoute.post(
  "/proxy",
  rateLimit({ windowMs: 60_000, max: 60, name: "market data requests" }),
  async (req, res) => {
    const { url, method = "GET", params } = req.body || {};
    if (!url || !isAllowedProxyUrl(url)) {
      return res.status(400).json({ error: "This URL is not allowed." });
    }
    if (String(method).toUpperCase() !== "GET") {
      return res.status(405).json({ error: "Only GET is allowed." });
    }
    try {
      const response = await axios.get(url, {
        params: params && typeof params === "object" ? params : undefined,
        headers: { Accept: "application/json" },
        timeout: 5000,
        maxRedirects: 0,
        maxContentLength: 5 * 1024 * 1024,
      });
      res.status(200).json(response.data);
    } catch (error) {
      const status = error.response?.status;
      res.status(status && status < 500 ? status : 502).json({ error: "Upstream request failed." });
    }
  }
);

export default proxyRoute;
