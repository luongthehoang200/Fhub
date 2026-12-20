import express from "express";
import { z } from "zod";
import { getMarketGateway } from "./index.js";
import { MarketDataError } from "./gateway.js";
import { relay } from "./relay.js";
import { validate } from "../../middleware/validate.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
import AppError from "../../lib/AppError.js";

const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, max: 120, name: "market data requests" }));

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const historyQuery = z.object({ from: isoDate.optional(), to: isoDate.optional() });

// Market errors become 4xx/5xx with the list of providers tried (no keys).
const handle = (fn) =>
  asyncHandler(async (req, res) => {
    try {
      res.json(await fn(req));
    } catch (err) {
      if (err.code === "INVALID_SYMBOL") throw new AppError(400, "INVALID_SYMBOL", err.message);
      if (err instanceof MarketDataError) {
        return res.status(502).json({ error: { code: err.code, message: err.message, attempts: err.attempts } });
      }
      throw err;
    }
  });

router.get("/providers", (req, res) => {
  const gw = getMarketGateway();
  res.json({ providers: gw.providers, breakers: gw.breakerState() });
});
router.get("/quote/:symbol", handle((req) => getMarketGateway().quote(req.params.symbol)));
router.get("/history/:symbol", validate(historyQuery, "query"), handle((req) => getMarketGateway().history(req.params.symbol, req.validatedQuery)));
router.get("/fundamentals/:symbol", handle((req) => getMarketGateway().fundamentals(req.params.symbol)));
router.get("/news/:symbol", handle((req) => getMarketGateway().news(req.params.symbol)));
router.get("/search", handle((req) => getMarketGateway().search(req.query.q)));

// Legacy relay: /api/market/relay/alphavantage/query?function=GLOBAL_QUOTE&symbol=AAPL
router.get(
  "/relay/:provider/*",
  asyncHandler(async (req, res) => {
    const { status, body } = await relay(req.params.provider, req.params[0], req.query);
    res.status(status).json(body);
  })
);

export default router;
