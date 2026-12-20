import express from "express";
import { z } from "zod";
import Noti from "../../Database_Schema/core/Noti.js";
import { isOwnerOrAdmin, isAdminUser } from "../../middleware/auth.js";
import { validate } from "../../src/middleware/validate.js";
import { asyncHandler } from "../../src/lib/asyncHandler.js";
import AppError from "../../src/lib/AppError.js";

// Notifications for one user. The :userId in the URL must be the logged-in user
// (or an admin), and :notiId must belong to that user.
const notiRoute = express.Router();

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().min(1).max(5000),
});

notiRoute
  .route("/api/notis/:userId")
  .get(
    isOwnerOrAdmin,
    asyncHandler(async (req, res) => {
      res.status(200).json(await Noti.find({ userId: req.params.userId }).sort({ createdAt: -1 }).limit(200));
    })
  )
  // Users may create notes for themselves (e.g. reminders); admins for anyone.
  .post(
    isOwnerOrAdmin,
    validate(createSchema),
    asyncHandler(async (req, res) => {
      const noti = await Noti.create({ userId: req.params.userId, ...req.body });
      res.status(201).json(noti);
    })
  )
  // Mark all as read
  .put(
    isOwnerOrAdmin,
    asyncHandler(async (req, res) => {
      res.status(200).json(await Noti.updateMany({ userId: req.params.userId }, { isRead: true }));
    })
  )
  .delete(
    isOwnerOrAdmin,
    asyncHandler(async (req, res) => {
      res.status(200).json(await Noti.deleteMany({ userId: req.params.userId }));
    })
  );

notiRoute
  .route("/api/notis/:userId/:notiId")
  .put(
    isOwnerOrAdmin,
    asyncHandler(async (req, res) => {
      const noti = await Noti.findOneAndUpdate(
        { _id: req.params.notiId, userId: req.params.userId },
        { isRead: true },
        { new: true }
      );
      if (!noti) throw new AppError(404, "NOT_FOUND", "Notification not found.");
      res.status(200).json(noti);
    })
  )
  .delete(
    isOwnerOrAdmin,
    asyncHandler(async (req, res) => {
      const noti = await Noti.findOneAndDelete({ _id: req.params.notiId, userId: req.params.userId });
      if (!noti) throw new AppError(404, "NOT_FOUND", "Notification not found.");
      res.status(200).json(noti);
    })
  );

export default notiRoute;
