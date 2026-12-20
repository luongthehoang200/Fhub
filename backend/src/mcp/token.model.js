import crypto from "node:crypto";
import mongoose from "mongoose";

// Personal access tokens for MCP clients. Only a SHA-256 hash is stored; the
// plaintext is shown once when created.
const tokenSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, maxlength: 60 },
    tokenHash: { type: String, required: true, unique: true },
    prefix: { type: String, required: true }, // first characters, to recognize a token in the UI
    scopes: { type: [String], enum: ["read", "trade"], default: ["read"] },
    lastUsedAt: Date,
    revokedAt: Date,
  },
  { timestamps: true }
);

export const hashToken = (plain) => crypto.createHash("sha256").update(plain).digest("hex");
export const newTokenValue = () => `fhub_pat_${crypto.randomBytes(24).toString("base64url")}`;

const McpToken = mongoose.models.McpToken || mongoose.model("McpToken", tokenSchema);
export default McpToken;

/** Resolves a bearer token to { userId, scopes } or null. */
export async function resolveToken(plain) {
  if (typeof plain !== "string" || !plain.startsWith("fhub_pat_")) return null;
  const token = await McpToken.findOneAndUpdate(
    { tokenHash: hashToken(plain), revokedAt: null },
    { $set: { lastUsedAt: new Date() } },
    { new: true }
  );
  return token ? { userId: String(token.userId), scopes: token.scopes } : null;
}
