import PriceBar from "./priceBar.model.js";

// MongoDB-backed store for daily bars.
export const mongoBarStore = {
  async find(symbol, from, to) {
    return PriceBar.find({ symbol, date: { $gte: from, $lte: to } })
      .sort({ date: 1 })
      .select("-_id date open high low close volume source")
      .lean();
  },
  async upsert(symbol, bars, source) {
    if (!bars?.length) return 0;
    const ops = bars.map((b) => ({
      updateOne: {
        filter: { symbol, date: b.date },
        update: { $set: { ...b, symbol, source } },
        upsert: true,
      },
    }));
    const res = await PriceBar.bulkWrite(ops, { ordered: false });
    return res.upsertedCount + res.modifiedCount;
  },
};
