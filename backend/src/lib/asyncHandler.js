// Express 4 does not catch rejected promises from async handlers. Wrap them so
// errors reach the central error handler instead of hanging the request.
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
