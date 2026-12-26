// Income/expense transactions for the goals page. Every route requires login,
// and a transaction can only be read or changed by its owner (or an admin).
import express from "express";
import { z } from "zod";
import Transaction from "../../Database_Schema/trading/Transaction.js";
import { isAuthenticated, isAdmin, isOwnerOrAdmin, canAccess, isAdminUser } from "../../middleware/auth.js";
import { validate } from "../../src/middleware/validate.js";
import { asyncHandler } from "../../src/lib/asyncHandler.js";
import AppError from "../../src/lib/AppError.js";

const transactionRoute = express.Router();

const baseFields = {
  description: z.string().trim().min(1).max(500),
  amount: z.coerce.number().finite(),
  category: z.string().trim().max(100).optional(),
  // Ignored for normal users: the owner is always the logged-in user.
  userId: z.string().optional(),
};

const createSchema = z.object({
  ...baseFields,
  date: z.coerce.date(),
  type: z.string().trim().min(1).max(50),
  balance: z.coerce.number().finite().optional(),
});

const updateSchema = z.object(baseFields);

// Admins may act for another user by passing userId; everyone else acts for themselves.
const ownerFor = (req) =>
  isAdminUser(req.user) && req.body.userId ? req.body.userId : String(req.user._id);

async function loadOwned(req) {
  const transaction = await Transaction.findById(req.params.transactionId);
  if (!transaction) throw new AppError(404, "NOT_FOUND", "Transaction not found.");
  if (!canAccess(req.user, transaction.userId)) {
    throw new AppError(403, "FORBIDDEN", "You can only access your own transactions.");
  }
  return transaction;
}

transactionRoute
  .route("/transactions/:transactionId")
  .get(
    isAuthenticated,
    asyncHandler(async (req, res) => {
      res.status(200).json(await loadOwned(req));
    })
  )
  .put(
    isAuthenticated,
    validate(updateSchema),
    asyncHandler(async (req, res) => {
      const transaction = await loadOwned(req);
      const { description, amount, category } = req.body;
      transaction.set({
        description,
        amount,
        type: amount > 0 ? "Income" : "Expense",
        ...(category !== undefined && { category }),
      });
      const updatedTransaction = await transaction.save();
      res.status(200).json({ message: "Transaction updated successfully", updatedTransaction });
    })
  )
  .delete(
    isAuthenticated,
    asyncHandler(async (req, res) => {
      const transaction = await loadOwned(req);
      await transaction.deleteOne();
      res.status(204).send();
    })
  );

transactionRoute
  .route("/transactions")
  .get(
    isAdmin,
    asyncHandler(async (req, res) => {
      res.status(200).json(await Transaction.find().limit(1000));
    })
  )
  .post(
    isAuthenticated,
    validate(createSchema),
    asyncHandler(async (req, res) => {
      const { description, date, type, category, balance } = req.body;
      // The form takes a positive number and a type; the stored amount is signed
      // (expenses negative), which the running balance and the charts rely on.
      let { amount } = req.body;
      if (/^expense$/i.test(type)) amount = -Math.abs(amount);
      else if (/^income$/i.test(type)) amount = Math.abs(amount);
      const userId = ownerFor(req);
      // Without a client-supplied balance, the server carries the running balance
      // forward from the user's latest transaction (the chat assistant relies on this).
      let runningBalance = balance;
      if (runningBalance === undefined) {
        const latest = await Transaction.findOne({ userId }).sort({ date: -1, _id: -1 }).select("balance").lean();
        runningBalance = Math.round(((Number(latest?.balance) || 0) + amount) * 100) / 100;
      }
      const transaction = new Transaction({
        userId,
        description,
        amount,
        balance: runningBalance,
        type,
        date,
        category: category || "Other",
      });
      res.status(201).json(await transaction.save());
    })
  )
  .delete(
    isAdmin,
    asyncHandler(async (req, res) => {
      await Transaction.deleteMany({});
      res.status(204).send();
    })
  );

transactionRoute
  .route("/transactions/u/:userId")
  .get(
    isOwnerOrAdmin,
    asyncHandler(async (req, res) => {
      res.status(200).json(await Transaction.find({ userId: req.params.userId }).sort({ date: 1, _id: 1 }));
    })
  )
  .delete(
    isOwnerOrAdmin,
    asyncHandler(async (req, res) => {
      const filter = { userId: req.params.userId };
      if (typeof req.body?.source === "string") filter.source = req.body.source;
      await Transaction.deleteMany(filter);
      res.status(200).send(`All transactions with userId: ${req.params.userId} deleted successfully`);
    })
  );

export default transactionRoute;
