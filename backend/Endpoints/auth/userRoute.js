import express from "express";
import { z } from "zod";
import User from "../../Database_Schema/core/User.js";
import { isAdmin, isOwnerOrAdmin, isAdminUser } from "../../middleware/auth.js";
import { validate } from "../../src/middleware/validate.js";
import { rateLimit } from "../../src/middleware/rateLimit.js";
import { asyncHandler } from "../../src/lib/asyncHandler.js";
import AppError from "../../src/lib/AppError.js";

const userRoute = express.Router();

// Only these profile fields can be changed by a user. Anything else in the body
// (accountData.priviledge, fincoin_balance, bankingAccountData...) is dropped.
const identitySchema = z
  .object({
    firstName: z.string().trim().max(60).optional(),
    lastName: z.string().trim().max(60).optional(),
    displayName: z.string().trim().max(60).optional(),
    // Profile pictures are stored as URLs or data URLs; cap the size.
    profilePicture: z.string().max(2_000_000).optional(),
  })
  .strip();

const updateUserSchema = z
  .object({
    identityData: identitySchema.optional(),
    // Changing the password requires the current one (OAuth users have none yet).
    passwordChange: z
      .object({
        currentPassword: z.string().optional(),
        newPassword: z.string().min(8, "Use at least 8 characters.").max(128),
      })
      .optional(),
  })
  .strip();

const settingsSchema = z.object({
  settings: z.object({ darkMode: z.boolean() }),
});

const registerSchema = z.object({
  accountData: z.object({
    username: z.string().trim().toLowerCase().email("Invalid email format").max(254),
    password: z.string().min(8, "Use at least 8 characters.").max(128),
  }),
  identityData: identitySchema.optional(),
});

// GET: a user's own record (secrets are removed by the model's toJSON).
userRoute.get(
  "/users/:userId",
  isOwnerOrAdmin,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.userId);
    if (!user) throw new AppError(404, "NOT_FOUND", "User not found.");
    res.status(200).json(user);
  })
);

userRoute.put(
  "/users/:userId/settings",
  isOwnerOrAdmin,
  validate(settingsSchema),
  asyncHandler(async (req, res) => {
    const result = await User.updateOne(
      { _id: req.params.userId },
      { $set: { "settings.darkMode": req.body.settings.darkMode } }
    );
    if (!result.matchedCount) throw new AppError(404, "NOT_FOUND", "User not found.");
    res.status(200).json({ message: "User settings updated successfully", darkMode: req.body.settings.darkMode });
  })
);

userRoute.put(
  "/users/:userId",
  isOwnerOrAdmin,
  validate(updateUserSchema),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.userId);
    if (!user) throw new AppError(404, "NOT_FOUND", "User not found.");

    if (req.body.identityData) {
      for (const [key, value] of Object.entries(req.body.identityData)) {
        if (value !== undefined) user.set(`identityData.${key}`, value);
      }
    }

    if (req.body.passwordChange) {
      const { currentPassword, newPassword } = req.body.passwordChange;
      const actingOnSelf = String(req.user._id) === String(user._id);
      // Admins resetting someone else's password skip the check; users must prove the old one.
      if (actingOnSelf && user.accountData.password) {
        const ok = currentPassword && (await user.comparePassword(currentPassword));
        if (!ok) throw new AppError(400, "WRONG_PASSWORD", "Your current password is incorrect.");
      } else if (!actingOnSelf && !isAdminUser(req.user)) {
        throw new AppError(403, "FORBIDDEN", "You can only change your own password.");
      }
      user.accountData.password = newPassword; // hashed by the pre-save hook
    }

    await user.save();
    res.status(200).json({ message: "User updated successfully", user });
  })
);

userRoute.delete(
  "/users/:userId",
  isOwnerOrAdmin,
  asyncHandler(async (req, res) => {
    const user = await User.findOneAndDelete({ _id: req.params.userId });
    if (!user) throw new AppError(404, "NOT_FOUND", "User not found.");
    if (String(req.user._id) === String(user._id)) {
      await new Promise((resolve) => req.logout(() => resolve()));
    }
    res.status(200).json({ message: "User deleted successfully" });
  })
);

userRoute.get(
  "/users",
  isAdmin,
  asyncHandler(async (req, res) => {
    const users = await User.find().limit(500);
    res.status(200).json(users);
  })
);

// POST: register a new local account. Privilege is always "user".
userRoute.post(
  "/users",
  rateLimit({ windowMs: 15 * 60_000, max: 10, name: "sign-up attempts" }),
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const email = req.body.accountData.username;
    const existing = await User.findOne({ $or: [{ email }, { "accountData.username": email }] });
    if (existing) throw new AppError(400, "EMAIL_TAKEN", "Email already registered");

    const newUser = await new User({
      email,
      accountData: { username: email, password: req.body.accountData.password, priviledge: "user" },
      identityData: req.body.identityData || {},
    }).save();

    res.status(200).json(newUser);
  })
);

export default userRoute;
