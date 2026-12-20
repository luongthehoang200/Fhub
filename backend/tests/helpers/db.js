import crypto from "node:crypto";
import mongoose from "mongoose";
import { beforeAll, afterAll, afterEach, inject } from "vitest";

export function useTestDatabase() {
  beforeAll(async () => {
    await mongoose.connect(inject("mongoUri"), { dbName: `fhub_test_${crypto.randomUUID().slice(0, 8)}` });
    // Build indexes the tests rely on (unique constraints). One legacy model with
    // a conflicting index must not block the others.
    for (const model of Object.values(mongoose.models)) {
      try {
        await model.createIndexes();
      } catch {
        // ignore legacy index conflicts
      }
    }
  });
  afterEach(async () => {
    if (mongoose.connection.readyState !== 1) return;
    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map((c) => c.deleteMany({})));
  });
  afterAll(async () => {
    if (mongoose.connection.readyState !== 1) return;
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}
