import AppError from "../lib/AppError.js";

// Validates req[part] with a Zod schema and replaces it with the parsed value,
// so unknown keys are dropped and handlers only see fields they allow.
export const validate = (schema, part = "body") => (req, res, next) => {
  const result = schema.safeParse(req[part] ?? {});
  if (!result.success) {
    const fields = {};
    for (const issue of result.error.issues) {
      fields[issue.path.join(".") || part] = issue.message;
    }
    return next(new AppError(400, "VALIDATION_ERROR", "Some fields are invalid.", fields));
  }
  if (part === "query") {
    // req.query is a getter in some Express versions; store parsed values separately.
    req.validatedQuery = result.data;
  } else {
    req[part] = result.data;
  }
  next();
};
