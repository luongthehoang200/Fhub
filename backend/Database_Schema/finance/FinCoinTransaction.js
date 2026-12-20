import mongoose from "mongoose";

// Transaction schema to track all FinCoin movements
const FinCoinTransactionSchema = new mongoose.Schema({
  user_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  amount: {
    type: Number,
    required: true,
  },
  transaction_type: {
    type: String,
    enum: ["earn", "spend"],
    required: true,
  },
  source: {
    type: String,
    enum: [
      "quiz_correct",
      "quiz_completion",
      "trade_execution",
      "daily_login",
      "milestone",
    ],
    required: true,
  },
  source_id: {
    type: mongoose.Schema.Types.ObjectId,
    required: false,
  },
  timestamp: {
    type: Date,
    default: Date.now,
  },
  description: {
    type: String,
    required: false,
  },
  // Makes a reward claimable once: e.g. "daily_login:2026-12-19".
  // Unique per user (sparse so spends and older rows without a key are fine).
  idempotency_key: {
    type: String,
    required: false,
  },
});

FinCoinTransactionSchema.index(
  { user_id: 1, idempotency_key: 1 },
  { unique: true, partialFilterExpression: { idempotency_key: { $type: "string" } } }
);

const FinCoinTransaction = mongoose.model(
  "FinCoinTransaction",
  FinCoinTransactionSchema
);

export default FinCoinTransaction;
