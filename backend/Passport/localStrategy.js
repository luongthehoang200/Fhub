import passportLocal from "passport-local";
import User from "../Database_Schema/core/User.js";

// One message for "no such account" and "wrong password", so the login form
// cannot be used to find out which emails have accounts.
const GENERIC_ERROR = "Incorrect email or password. Please try again.";

const localStrategy = new passportLocal.Strategy(
  { passReqToCallback: true },
  async (req, username, password, done) => {
    try {
      const email = String(username || "").trim().toLowerCase();
      const user = await User.findOne({ "accountData.username": email });
      const ok = user ? await user.comparePassword(password) : false;
      if (!ok) {
        req.authError = GENERIC_ERROR;
        return done(null, false);
      }
      return done(null, user);
    } catch (err) {
      return done(err);
    }
  }
);

export default localStrategy;
