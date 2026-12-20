// Runs before every test file: a clean, offline configuration.
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.SESSION_SECRET = "test-secret-test-secret-test-secret!!";
process.env.TOKEN_ENCRYPTION_KEY = "0".repeat(64);
process.env.AGENT_DAILY_TOKEN_BUDGET = "1000000";
for (const k of Object.keys(process.env)) {
  if (/API_KEY|_KEY$|APIKEY|SECRET$|MONGO_URI|PLAID_|SEC_USER_AGENT/.test(k) && !["SESSION_SECRET", "TOKEN_ENCRYPTION_KEY"].includes(k)) {
    delete process.env[k];
  }
}
