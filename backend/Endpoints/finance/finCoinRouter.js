import mongoose from "mongoose";
import express from "express";
import User from "../../Database_Schema/core/User.js";
import FinCoinTransaction from "../../Database_Schema/finance/FinCoinTransaction.js";
import { isAuthenticated } from "../../middleware/auth.js";
import { logger } from "../../src/lib/logger.js";

const finCoinRouter = express.Router();

// Get user's current FinCoin balance
finCoinRouter.get("/balance", isAuthenticated, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("fincoin_balance");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.json({ balance: user.fincoin_balance });
  } catch (error) {
    logger.error("Error fetching FinCoin balance:", error);
    return res.status(500).json({ message: "Server error" });
  }
});

// Rewards are defined on the server. The client only says which reward it is
// claiming; it can no longer choose the amount (it used to send any number).
export const REWARDS = {
  daily_login: {
    amount: 5,
    description: "Daily login reward",
    // One claim per UTC day.
    key: () => `daily_login:${new Date().toISOString().slice(0, 10)}`,
  },
};

finCoinRouter.post("/earn", isAuthenticated, async (req, res) => {
  const reward = REWARDS[req.body?.source];
  if (!reward) {
    return res.status(400).json({ message: "This reward cannot be claimed from the client" });
  }
  try {
    const transaction = await FinCoinTransaction.create({
      user_id: req.user._id,
      amount: reward.amount,
      transaction_type: "earn",
      source: req.body.source,
      description: reward.description,
      idempotency_key: reward.key(),
    });
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $inc: { fincoin_balance: reward.amount } },
      { new: true }
    ).select("fincoin_balance");
    return res.json({ transaction, new_balance: user.fincoin_balance });
  } catch (error) {
    if (error?.code === 11000) {
      const user = await User.findById(req.user._id).select("fincoin_balance");
      return res.status(409).json({ message: "Reward already claimed", new_balance: user?.fincoin_balance ?? 0 });
    }
    logger.error("Error adding FinCoins:", error.message);
    return res.status(500).json({ message: "Server error" });
  }
});

finCoinRouter.post("/spend", isAuthenticated, async (req, res) => {
  const amount = Number(req.body?.amount);
  const { source, source_id, description } = req.body || {};
  if (!Number.isInteger(amount) || amount <= 0 || amount > 1_000_000 || !source) {
    return res.status(400).json({ message: "A positive whole amount and a source are required" });
  }
  try {
    // Atomic: only succeeds when the balance covers the amount, so two parallel
    // requests cannot both spend the same coins.
    const user = await User.findOneAndUpdate(
      { _id: req.user._id, fincoin_balance: { $gte: amount } },
      { $inc: { fincoin_balance: -amount } },
      { new: true }
    ).select("fincoin_balance");
    if (!user) {
      return res.status(400).json({ message: "Insufficient FinCoin balance" });
    }
    const transaction = await FinCoinTransaction.create({
      user_id: req.user._id,
      amount,
      transaction_type: "spend",
      source,
      source_id: source_id || null,
      description: typeof description === "string" ? description.slice(0, 200) : "",
    });
    return res.json({ transaction, new_balance: user.fincoin_balance });
  } catch (error) {
    logger.error("Error spending FinCoins:", error.message);
    return res.status(500).json({ message: "Server error" });
  }
});

// Get user's transaction history
finCoinRouter.get("/transactions", isAuthenticated, async (req, res) => {
  try {
    const transactions = await FinCoinTransaction.find({
      user_id: req.user.id,
    }).sort({ timestamp: -1 });

    return res.json(transactions);
  } catch (error) {
    logger.error("Error fetching FinCoin transactions:", error);
    return res.status(500).json({ message: "Server error" });
  }
});

// Get FinCoin leaderboard
finCoinRouter.get("/leaderboard", async (req, res) => {
  try {
    const timeFrame = req.query.timeFrame || "all-time";
    const userId = req.user ? req.user.id : null; // Get current user if authenticated
    let dateFilter = {};

    // Set date filter based on timeFrame
    if (timeFrame === "daily") {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      dateFilter = { timestamp: { $gte: today } };
    } else if (timeFrame === "weekly") {
      const weekStart = new Date();
      weekStart.setDate(weekStart.getDate() - weekStart.getDay());
      weekStart.setHours(0, 0, 0, 0);
      dateFilter = { timestamp: { $gte: weekStart } };
    }

    let leaderboard;
    let currentUserRank = null;

    // For all-time, simply get top users by balance
    if (timeFrame === "all-time") {
      leaderboard = await User.find()
        .select(
          "_id identityData.displayName identityData.profilePicture fincoin_balance"
        )
        .sort({ fincoin_balance: -1 })
        .limit(10);

      // Map the response to the format expected by frontend
      leaderboard = leaderboard.map((user) => ({
        _id: user._id,
        displayName:
          user.identityData.displayName ||
          `User ${user._id.toString().slice(-4)}`,
        profilePicture: user.identityData.profilePicture || null,
        fincoin_balance: user.fincoin_balance || 0,
        // Add these fields with default values since we don't track them yet
        tradesExecuted: 0,
      }));

      // If user is authenticated and not in top 10, get their rank
      if (userId) {
        const userInTop10 = leaderboard.some(
          (user) => user._id.toString() === userId.toString()
        );

        if (!userInTop10) {
          const user = await User.findById(userId).select(
            "identityData.displayName identityData.profilePicture fincoin_balance"
          );

          if (user) {
            // Count users with higher balance
            const higherRanked = await User.countDocuments({
              fincoin_balance: { $gt: user.fincoin_balance },
            });

            currentUserRank = {
              rank: higherRanked + 1,
              _id: user._id,
              displayName:
                user.identityData.displayName ||
                `User ${user._id.toString().slice(-4)}`,
              profilePicture: user.identityData.profilePicture || null,
              fincoin_balance: user.fincoin_balance || 0,
              tradesExecuted: 0,
            };
          }
        }
      }
    } else {
      // For daily/weekly, aggregate transactions
      leaderboard = await FinCoinTransaction.aggregate([
        { $match: { ...dateFilter, transaction_type: "earn" } },
        {
          $group: {
            _id: "$user_id",
            total_earned: { $sum: "$amount" },
            transaction_count: { $sum: 1 },
          },
        },
        { $sort: { total_earned: -1 } },
        { $limit: 10 },
        {
          $lookup: {
            from: "users",
            localField: "_id",
            foreignField: "_id",
            as: "user_info",
          },
        },
        { $unwind: "$user_info" },
        {
          $project: {
            _id: 1,
            displayName: "$user_info.identityData.displayName",
            profilePicture: "$user_info.identityData.profilePicture",
            total_earned: 1,
            transaction_count: 1,
          },
        },
      ]);

      // Map the response to match expected format
      leaderboard = leaderboard.map((entry) => ({
        _id: entry._id,
        displayName:
          entry.displayName || `User ${entry._id.toString().slice(-4)}`,
        profilePicture: entry.profilePicture || null,
        fincoin_balance: entry.total_earned || 0,
        tradesExecuted: 0,
      }));

      // If user is authenticated, get their rank for this time period
      if (userId) {
        const userInTop10 = leaderboard.some(
          (entry) => entry._id.toString() === userId.toString()
        );

        if (!userInTop10) {
          // Get user's transactions for this time period
          const userTransactions = await FinCoinTransaction.aggregate([
            {
              $match: {
                ...dateFilter,
                transaction_type: "earn",
                user_id: new mongoose.Types.ObjectId(String(userId)),
              },
            },
            {
              $group: {
                _id: "$user_id",
                total_earned: { $sum: "$amount" },
                transaction_count: { $sum: 1 },
              },
            },
          ]);

          if (userTransactions.length > 0) {
            const userTotal = userTransactions[0].total_earned;

            // Count users with higher earnings in this period
            const higherRanked = await FinCoinTransaction.aggregate([
              { $match: { ...dateFilter, transaction_type: "earn" } },
              {
                $group: {
                  _id: "$user_id",
                  total: { $sum: "$amount" },
                },
              },
              { $match: { total: { $gt: userTotal } } },
              { $count: "count" },
            ]);

            const user = await User.findById(userId).select(
              "identityData.displayName identityData.profilePicture"
            );

            currentUserRank = {
              rank: higherRanked.length > 0 ? higherRanked[0].count + 1 : 1,
              _id: userId,
              displayName:
                user.identityData.displayName ||
                `User ${userId.toString().slice(-4)}`,
              profilePicture: user.identityData.profilePicture || null,
              fincoin_balance: userTotal,
              tradesExecuted: 0,
            };
          }
        }
      }
    }

    return res.json({
      topUsers: leaderboard,
      currentUserRank,
    });
  } catch (error) {
    logger.error("Error fetching FinCoin leaderboard:", error);
    return res.status(500).json({ message: "Server error" });
  }
});

export default finCoinRouter;
