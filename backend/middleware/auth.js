// Authentication and authorization middleware.
// Rule of thumb: the user's identity always comes from the session (req.user),
// never from the request body or a URL the client chose.

export const isAdminUser = (user) => user?.accountData?.priviledge === "admin";

// True when `user` owns a record whose owner id is `ownerId`, or is an admin.
export const canAccess = (user, ownerId) =>
  Boolean(user) && (isAdminUser(user) || (ownerId != null && String(ownerId) === String(user._id)));

export const isAuthenticated = (req, res, next) => {
  if (req.isAuthenticated()) return next();
  return res.status(401).json({ message: "Unauthorized: Please log in" });
};

// Lets anonymous requests through; routes check req.user themselves.
export const softAuth = (req, res, next) => next();

export const isAdmin = (req, res, next) => {
  if (req.isAuthenticated() && isAdminUser(req.user)) return next();
  return res.status(403).json({ message: "Forbidden: Admin access required" });
};

// Allows the request when :userId (or :id) in the URL is the logged-in user, or for admins.
export const isOwnerOrAdmin = (req, res, next) => {
  if (!req.isAuthenticated()) {
    return res.status(401).json({ message: "Unauthorized: Please log in" });
  }
  const requestedUserId = req.params.userId || req.params.id;
  if (canAccess(req.user, requestedUserId)) return next();
  return res.status(403).json({ message: "Forbidden: You can only access your own data" });
};
