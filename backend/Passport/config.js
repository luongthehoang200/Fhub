import passport from "passport";
import session from "express-session";
import MongoStore from "connect-mongo";
import localStrategy from "./localStrategy.js";
import User from "../Database_Schema/core/User.js";
import { env } from "../src/config/env.js";
import { logger } from "../src/lib/logger.js";

/**
 * Sessions + Passport.
 * - Sessions live in MongoDB when MONGO_URI is set (the old code used `require`
 *   inside an ES module, which threw and silently fell back to memory sessions).
 * - Pass `{ store }` to override, e.g. in tests.
 */
const passportConfig = (app, { store } = {}) => {
  passport.use(localStrategy);

  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    import("./googleStrategy.js")
      .then((mod) => {
        passport.use(mod.default);
        logger.info("Google OAuth strategy configured");
      })
      .catch((err) => logger.error("Failed to load Google OAuth strategy", { err: err.message }));
  } else {
    logger.warn("Google OAuth credentials not found; skipping Google login");
  }

  const sessionConfig = {
    name: "fhub.sid",
    secret: env.sessionSecret || "dev-only-insecure-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 24 * 60 * 60 * 1000,
      secure: env.isProduction,
      // Frontend and API are on different sites in production, which needs "none".
      sameSite: env.isProduction ? "none" : "lax",
      httpOnly: true,
      path: "/",
    },
  };

  if (store) {
    sessionConfig.store = store;
  } else if (env.mongoUri && !env.isTest) {
    sessionConfig.store = MongoStore.create({
      mongoUrl: env.mongoUri,
      ttl: 24 * 60 * 60,
      touchAfter: 3600,
    });
  } else if (!env.isTest) {
    logger.warn("No MONGO_URI: using in-memory sessions (lost on restart)");
  }

  if (env.isProduction) app.set("trust proxy", 1);
  app.use(session(sessionConfig));
  app.use(passport.initialize());
  app.use(passport.session());

  passport.serializeUser((user, done) => done(null, user.id));

  passport.deserializeUser(async (userId, done) => {
    if (!userId) return done(null, null);
    try {
      const user = await User.findById(userId);
      done(null, user || null);
    } catch (err) {
      logger.warn("deserializeUser failed", { err: err.message });
      done(null, null);
    }
  });
};

export default passportConfig;
