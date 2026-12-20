import axios from "axios";
import mongoose from "mongoose";
import { env } from "../../config/env.js";
import { createMarketGateway } from "./gateway.js";
import { mongoBarStore } from "./barStore.js";
import { finnhubProvider } from "./providers/finnhub.js";
import { polygonProvider } from "./providers/polygon.js";
import { alphaVantageProvider } from "./providers/alphaVantage.js";
import { binanceProvider } from "./providers/binance.js";
import { coingeckoProvider } from "./providers/coingecko.js";

// Default provider order. Stocks: Finnhub (quotes/fundamentals/news) ->
// Polygon (history/news) -> Alpha Vantage. Crypto: Binance -> CoinGecko.
export function defaultProviders(http = axios) {
  return [
    finnhubProvider({ apiKey: env.finnhubKey, http }),
    polygonProvider({ apiKey: env.polygonKey, http }),
    alphaVantageProvider({ apiKey: env.alphaVantageKey, http }),
    binanceProvider({ http }),
    coingeckoProvider({ apiKey: process.env.COINGECKO_API_KEY, http }),
  ];
}

// The DB bar store is used only once MongoDB is connected.
const lazyBarStore = {
  find: (...a) => (mongoose.connection.readyState === 1 ? mongoBarStore.find(...a) : Promise.resolve([])),
  upsert: (...a) => (mongoose.connection.readyState === 1 ? mongoBarStore.upsert(...a) : Promise.resolve(0)),
};

let instance = null;

/** The process-wide gateway. Tests can replace it with setMarketGateway(). */
export function getMarketGateway() {
  instance ??= createMarketGateway({ providers: defaultProviders(), barStore: lazyBarStore });
  return instance;
}

export function setMarketGateway(gateway) {
  instance = gateway;
}
