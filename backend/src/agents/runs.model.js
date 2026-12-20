import mongoose from "mongoose";

// Who owns which agent thread, plus a summary for history and cost tracking.
// LangGraph checkpoints hold the full state; this is the index.
const runSchema = new mongoose.Schema(
  {
    threadId: { type: String, required: true, unique: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    kind: { type: String, enum: ["research", "portfolio"], required: true },
    input: { type: String, maxlength: 2000 },
    status: { type: String, default: "running" },
    tokens: { type: Number, default: 0 },
    durationMs: Number,
    verified: Boolean,
    error: String,
  },
  { timestamps: true }
);

export default mongoose.models.AgentRun || mongoose.model("AgentRun", runSchema);
