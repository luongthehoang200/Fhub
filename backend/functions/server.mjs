// Netlify Functions adapter. Kept so the current deployment keeps working while
// the API moves to a long-running host (see backend/src/server.js). Streaming
// agent runs and Socket.IO need the long-running server.
import serverless from "serverless-http";
import mongoose from "mongoose";
import { createApp, connectToMongoDB } from "../src/app.js";

const app = createApp();
const wrapped = serverless(app);

export const handler = async (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false;
  if (!mongoose.connection.readyState) {
    try {
      await connectToMongoDB();
    } catch {
      return { statusCode: 500, body: JSON.stringify({ error: "Failed to connect to database" }) };
    }
  }
  return wrapped(event, context);
};
