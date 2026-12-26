// Savings goals for the goals page. The owner is always the signed-in user (an
// admin may pass userId); unknown fields are dropped rather than rejected, so
// the page can send its whole form. Money is added with an atomic $inc, so two
// quick contributions never overwrite each other.
import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import Goal from "../../../Database_Schema/finance/Goal.js";
import { isAuthenticated, isAdmin, isOwnerOrAdmin, canAccess, isAdminUser } from "../../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
import AppError from "../../lib/AppError.js";

const router = express.Router();

const money = () => z.coerce.number().finite().min(0).max(1e12);
const fields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000),
  category: z.string().trim().min(1).max(100),
  targetAmount: money().positive(),
  currentAmount: money(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
};
const datesInOrder = (g) => !g.startDate || !g.endDate || g.endDate >= g.startDate;
const dateRule = { message: "The end date must be on or after the start date.", path: ["endDate"] };
const createSchema = z
  .object({
    ...fields,
    description: fields.description.optional().default(""),
    currentAmount: money().default(0),
    userId: z.string().optional(), // honoured for admins only
  })
  .refine(datesInOrder, dateRule);
// Every field optional and without defaults: only what is sent changes.
const updateSchema = z.object(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.optional()]))).refine(datesInOrder, dateRule);
const contributionSchema = z.object({ amount: z.coerce.number().finite().positive().max(1e12) });

const round2 = (n) => Math.round(n * 100) / 100;

async function loadOwned(req) {
  if (!mongoose.isValidObjectId(req.params.goalId)) throw new AppError(404, "NOT_FOUND", "Goal not found.");
  const goal = await Goal.findById(req.params.goalId);
  if (!goal) throw new AppError(404, "NOT_FOUND", "Goal not found.");
  if (!canAccess(req.user, goal.userId)) throw new AppError(403, "FORBIDDEN", "You can only access your own goals.");
  return goal;
}

router
  .route("/goals")
  .get(
    isAdmin,
    asyncHandler(async (req, res) => {
      res.json(await Goal.find().limit(1000));
    })
  )
  .post(
    isAuthenticated,
    validate(createSchema),
    asyncHandler(async (req, res) => {
      const { userId, ...body } = req.body;
      const owner = isAdminUser(req.user) && userId ? userId : req.user._id;
      const goal = await Goal.create({ ...body, currentAmount: round2(body.currentAmount), userId: owner, isAchieved: body.currentAmount >= body.targetAmount });
      res.status(201).json(goal);
    })
  );

router
  .route("/goals/:goalId")
  .get(
    isAuthenticated,
    asyncHandler(async (req, res) => {
      res.json(await loadOwned(req));
    })
  )
  .put(
    isAuthenticated,
    validate(updateSchema),
    asyncHandler(async (req, res) => {
      const goal = await loadOwned(req);
      // userId is not in the schema, so the owner never changes.
      goal.set(Object.fromEntries(Object.entries(req.body).filter(([, v]) => v !== undefined)));
      if (goal.endDate < goal.startDate) throw new AppError(400, "VALIDATION_ERROR", "The end date must be on or after the start date.");
      goal.isAchieved = goal.currentAmount >= goal.targetAmount;
      res.json({ message: "Goal updated successfully", updatedGoal: await goal.save() });
    })
  )
  .delete(
    isAuthenticated,
    asyncHandler(async (req, res) => {
      const goal = await loadOwned(req);
      await goal.deleteOne();
      res.status(204).send();
    })
  );

/** Adds money to a goal. Returns the updated goal. */
router.post(
  "/goals/:goalId/contributions",
  isAuthenticated,
  validate(contributionSchema),
  asyncHandler(async (req, res) => {
    const goal = await loadOwned(req);
    const updated = await Goal.findByIdAndUpdate(goal._id, { $inc: { currentAmount: round2(req.body.amount) } }, { new: true });
    if (updated.currentAmount >= updated.targetAmount && !updated.isAchieved) {
      updated.isAchieved = true;
      await updated.save();
    }
    res.json(updated);
  })
);

router
  .route("/goals/u/:userId")
  .get(
    isOwnerOrAdmin,
    asyncHandler(async (req, res) => {
      if (!mongoose.isValidObjectId(req.params.userId)) return res.json([]);
      res.json(await Goal.find({ userId: req.params.userId }).sort({ endDate: 1, _id: 1 }));
    })
  )
  .delete(
    isOwnerOrAdmin,
    asyncHandler(async (req, res) => {
      await Goal.deleteMany({ userId: req.params.userId });
      res.status(204).send();
    })
  );

export default router;
