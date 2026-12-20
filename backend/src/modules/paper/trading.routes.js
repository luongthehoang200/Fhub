import express from "express";
import { z } from "zod";
import { executePaperOrder } from "./paperTrading.js";
import { getMarketGateway } from "../market/index.js";
import { getPortfolioSnapshot } from "../portfolio/portfolio.service.js";
import { isAuthenticated } from "../../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { asyncHandler } from "../../lib/asyncHandler.js";

// Endpoints the stock simulator page already calls (they were missing from the
// backend, so orders always failed).
const router = express.Router();

const orderSchema = z.object({
  symbol: z.string().trim().min(1).max(15),
  quantity: z.coerce.number().positive().max(1_000_000),
  action: z.enum(["buy", "sell"]),
  price: z.coerce.number().positive().optional(), // only a dev fallback; the server prices the order
});

router.post(
  "/trading/execute-order",
  isAuthenticated,
  validate(orderSchema),
  asyncHandler(async (req, res) => {
    try {
      const { transaction, price, priceSource } = await executePaperOrder({
        userId: req.user._id,
        symbol: req.body.symbol,
        side: req.body.action,
        quantity: req.body.quantity,
        gateway: getMarketGateway(),
        limits: { maxOrderValue: Infinity, maxPositionPct: 1, maxOrdersPerBatch: 1 },
        fallbackPrice: req.body.price,
      });
      res.json({ success: true, transaction, price, priceSource });
    } catch (err) {
      if (err.code === "ORDER_REJECTED") {
        return res.status(400).json({ success: false, code: "orderRejected", message: err.reasons.join("; ") });
      }
      throw err;
    }
  })
);

router.get(
  "/market/stock-price/:symbol",
  asyncHandler(async (req, res) => {
    try {
      const q = await getMarketGateway().quote(req.params.symbol);
      res.json({ symbol: q.data.symbol, price: q.data.price, changePercent: q.data.changePercent, source: q.provenance.source });
    } catch {
      res.status(502).json({ error: "No price available right now." });
    }
  })
);

router.get(
  "/trading/portfolio",
  isAuthenticated,
  asyncHandler(async (req, res) => {
    res.json(await getPortfolioSnapshot(req.user._id, getMarketGateway()));
  })
);

export default router;
