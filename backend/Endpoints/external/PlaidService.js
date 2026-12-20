// Plaid bank linking, one Item per user.
// The old version was the Plaid quickstart: one global access token shared by
// every visitor, no login check, and the token returned to the browser.
import express from "express";
import { Configuration, PlaidApi, PlaidEnvironments, Products } from "plaid";
import User from "../../Database_Schema/core/User.js";
import { isAuthenticated } from "../../middleware/auth.js";
import { asyncHandler } from "../../src/lib/asyncHandler.js";
import AppError from "../../src/lib/AppError.js";
import { encrypt, decrypt } from "../../src/lib/secretBox.js";
import { env } from "../../src/config/env.js";

const plaidRoute = express.Router();

const PLAID_PRODUCTS = (process.env.PLAID_PRODUCTS || Products.Transactions).split(",");
const PLAID_COUNTRY_CODES = (process.env.PLAID_COUNTRY_CODES || "US").split(",");

let client = null;
function plaid() {
  if (client) return client;
  if (!env.plaidClientId || !env.plaidSecret) {
    throw new AppError(503, "PLAID_DISABLED", "Bank linking is not configured.");
  }
  client ??= new PlaidApi(
    new Configuration({
      basePath: PlaidEnvironments[env.plaidEnv],
      baseOptions: {
        headers: { "PLAID-CLIENT-ID": env.plaidClientId, "PLAID-SECRET": env.plaidSecret },
      },
    })
  );
  return client;
}

// Tests can inject a fake Plaid client.
export function setPlaidClient(fake) {
  client = fake;
}

plaidRoute.use(isAuthenticated);

plaidRoute.get("/status", asyncHandler(async (req, res) => {
  const linked = Boolean(req.user.plaid?.accessTokenEnc);
  res.json({ linked, linkedAt: linked ? req.user.plaid.linkedAt : null });
}));

plaidRoute.post("/create-link-token", asyncHandler(async (req, res) => {
  const configs = {
    user: { client_user_id: String(req.user._id) },
    client_name: "Fhub",
    products: PLAID_PRODUCTS,
    country_codes: PLAID_COUNTRY_CODES,
    language: "en",
  };
  if (process.env.PLAID_REDIRECT_URI) configs.redirect_uri = process.env.PLAID_REDIRECT_URI;
  const { data } = await plaid().linkTokenCreate(configs);
  res.json({ link_token: data.link_token, expiration: data.expiration });
}));

plaidRoute.post("/exchange-token", asyncHandler(async (req, res) => {
  const publicToken = req.body?.public_token;
  if (typeof publicToken !== "string" || !publicToken) {
    throw new AppError(400, "VALIDATION_ERROR", "public_token is required.");
  }
  const { data } = await plaid().itemPublicTokenExchange({ public_token: publicToken });
  await User.updateOne(
    { _id: req.user._id },
    { $set: { plaid: { itemId: data.item_id, accessTokenEnc: encrypt(data.access_token), cursor: null, linkedAt: new Date() } } }
  );
  // The access token stays on the server.
  res.json({ linked: true, item_id: data.item_id });
}));

plaidRoute.get("/transactions", asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("plaid");
  if (!user?.plaid?.accessTokenEnc) throw new AppError(400, "NOT_LINKED", "Link a bank account first.");
  const accessToken = decrypt(user.plaid.accessTokenEnc);

  let cursor = user.plaid.cursor || undefined;
  let added = [];
  let hasMore = true;
  let pages = 0;
  while (hasMore && pages < 10) {
    const { data } = await plaid().transactionsSync({ access_token: accessToken, cursor });
    added = added.concat(data.added);
    cursor = data.next_cursor;
    hasMore = data.has_more;
    pages += 1;
  }
  await User.updateOne({ _id: req.user._id }, { $set: { "plaid.cursor": cursor } });

  const latest = [...added].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 20);
  res.json({ latest_transactions: latest });
}));

plaidRoute.delete("/link", asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("plaid");
  if (user?.plaid?.accessTokenEnc) {
    try {
      await plaid().itemRemove({ access_token: decrypt(user.plaid.accessTokenEnc) });
    } catch {
      // Remove locally even if Plaid already forgot the item.
    }
  }
  await User.updateOne({ _id: req.user._id }, { $unset: { plaid: 1 } });
  res.json({ linked: false });
}));

export default plaidRoute;
