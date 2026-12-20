import mongoose from "mongoose";

// Daily candles stored by the sync job, so backtests and agents read our own DB
// instead of calling rate-limited APIs on every request.
const priceBarSchema = new mongoose.Schema(
  {
    symbol: { type: String, required: true },
    date: { type: String, required: true }, // YYYY-MM-DD (UTC trading day)
    open: Number,
    high: Number,
    low: Number,
    close: { type: Number, required: true },
    volume: Number,
    source: { type: String, required: true },
  },
  { timestamps: true }
);
priceBarSchema.index({ symbol: 1, date: 1 }, { unique: true });

export default mongoose.models.PriceBar || mongoose.model("PriceBar", priceBarSchema);
