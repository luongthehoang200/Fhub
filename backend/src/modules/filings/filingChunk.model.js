import mongoose from "mongoose";

// Parsed SEC filing passages. A filing is fetched and chunked once; embeddings
// are filled in the first time a chunk is a search candidate, then reused.
const filingChunkSchema = new mongoose.Schema(
  {
    url: { type: String, required: true }, // the filing document URL (unique per filing)
    idx: { type: Number, required: true },
    ticker: String,
    form: String,
    filingDate: String,
    section: String,
    text: { type: String, required: true },
    embedding: { type: [Number], default: undefined },
    embeddingModel: String,
  },
  { timestamps: true }
);
filingChunkSchema.index({ url: 1, idx: 1 }, { unique: true });

export default mongoose.models.FilingChunk || mongoose.model("FilingChunk", filingChunkSchema);
