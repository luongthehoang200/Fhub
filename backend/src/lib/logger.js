// Minimal leveled logger. LOG_LEVEL=debug|info|warn|error (default: info, or
// "silent" during tests). Never log passwords, tokens or whole user objects.
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };
const configured = process.env.LOG_LEVEL || (process.env.NODE_ENV === "test" ? "silent" : "info");
const threshold = LEVELS[configured] ?? LEVELS.info;

const fmt = (v) => {
  if (v instanceof Error) return v.message;
  if (v && typeof v === "object") {
    try {
      return JSON.stringify(v).slice(0, 2000);
    } catch {
      return "[unserializable]";
    }
  }
  return String(v);
};

function log(level, message, ...rest) {
  if (LEVELS[level] < threshold) return;
  const line = [message, ...rest].map(fmt).join(" ");
  // In MCP stdio mode stdout is the protocol channel: everything goes to stderr.
  const toStderr = process.env.MCP_STDIO === "1" || level === "error" || level === "warn";
  (toStderr ? console.error : console.log)(`[${level}] ${line}`);
}

export const logger = {
  debug: (...a) => log("debug", ...a),
  info: (...a) => log("info", ...a),
  warn: (...a) => log("warn", ...a),
  error: (...a) => log("error", ...a),
};
