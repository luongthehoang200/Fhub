// Routes for logging in and out with Passport (local accounts and Google OAuth).
import passport from "passport";
import express from "express";
import { setupUserDocuments } from "../../utils/file-management/setupUserDocuments.js";
import { rateLimit } from "../../src/middleware/rateLimit.js";
import { logger } from "../../src/lib/logger.js";

const authRoute = express.Router();

// Where to send the browser after Google login. Empty means "same site as the API".
const FRONTEND_URL = (process.env.FRONTEND_URL || "").replace(/\/$/, "");

// Only allow in-app paths like "/portfolio?tab=2". Rejects "https://evil.com",
// "//evil.com" and "/\evil.com", which browsers treat as other sites.
export function safeRedirectPath(value) {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  if (/[\r\n]/.test(value)) return null;
  return value;
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 10,
  name: "login attempts",
  key: (req) => `${req.ip}|${String(req.body?.username || "").toLowerCase()}`,
});

authRoute.get(
  "/auth/google",
  (req, res, next) => {
    const redirect = safeRedirectPath(req.query.redirect);
    if (redirect) req.session.redirectAfterAuth = redirect;
    next();
  },
  passport.authenticate("google", { scope: ["email", "profile"], prompt: "select_account", state: true })
);

authRoute.get("/auth/google/callback", (req, res, next) => {
  passport.authenticate("google", async (err, user, info) => {
    if (err) return next(err);
    if (!user) return res.redirect(`${FRONTEND_URL}/login`);

    await setupUserDocuments(user._id);
    const isNewUser = Boolean(info?.isNewUser);
    // Read before logIn: Passport regenerates the session on login.
    const redirectPath = safeRedirectPath(req.session.redirectAfterAuth);

    req.logIn(user, (loginErr) => {
      if (loginErr) return next(loginErr);
      if (isNewUser) req.session.isNewUser = true;
      if (redirectPath) return res.redirect(`${FRONTEND_URL}${redirectPath}`);
      return res.redirect(`${FRONTEND_URL}${isNewUser ? "/?showTutorial=true" : "/"}`);
    });
  })(req, res, next);
});

authRoute.post(
  "/auth/login",
  loginLimiter,
  passport.authenticate("local", { failWithError: true }),
  async (req, res) => {
    await setupUserDocuments(req.user?._id);
    res.status(200).json({ user: req.user, isNewUser: false });
  },
  // eslint-disable-next-line no-unused-vars
  (err, req, res, next) => {
    res.status(401).send(req.authError || "Incorrect email or password. Please try again.");
  }
);

authRoute.get("/auth/logout", (req, res, next) => {
  req.logout((err) => {
    if (err) return next(err);
    req.session.destroy((destroyErr) => {
      if (destroyErr) return next(destroyErr);
      res.clearCookie("fhub.sid");
      res.clearCookie("connect.sid");
      return res.redirect(`${FRONTEND_URL}/login`);
    });
  });
});

// Used by the client to set up app state. The user object never contains secrets
// (see the toJSON transform on the User model).
authRoute.get("/auth/test", (req, res) => {
  const isAuth = req.isAuthenticated();
  res.json({ isAuthenticated: isAuth, user: isAuth ? req.user : null });
});

authRoute.get("/auth/current-user", (req, res) => {
  if (req.isAuthenticated()) {
    return res.status(200).json({ isAuthenticated: true, user: req.user });
  }
  return res.status(401).json({ isAuthenticated: false, message: "User is not authenticated" });
});

authRoute.get("/auth/is-new-user", (req, res) => {
  if (!req.isAuthenticated()) {
    return res.status(401).json({ isAuthenticated: false, message: "User is not authenticated" });
  }
  const isNewUser = Boolean(req.session.isNewUser);
  if (isNewUser) req.session.isNewUser = false;
  logger.debug("is-new-user checked", { isNewUser });
  return res.status(200).json({ isNewUser });
});

export default authRoute;
