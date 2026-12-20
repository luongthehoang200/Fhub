import mongoose from "mongoose";

// Append-only record of agent proposals, human decisions and fills.
const auditSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    kind: { type: String, enum: ["proposal", "approval", "rejection", "fill", "guardrail_block"], required: true },
    runId: String,
    detail: mongoose.Schema.Types.Mixed,
  },
  { timestamps: true }
);

export default mongoose.models.AuditLog || mongoose.model("AuditLog", auditSchema);
