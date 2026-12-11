// Shared authentication and role-based authorization middleware.
// Apply these to protected endpoints, e.g.:
//   router.get("/orders", verifyToken, verifyRole("vendor"), async (req, res) => { ... });

export async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).send({ error: "Unauthorized" });
  }

  // TODO: verify the token with the auth provider you choose, then set
  // req.user = { email, role } and call next().
  return res.status(501).send({ error: "Token verification is not configured yet" });
}

// Allows the request only if the logged-in user has one of the given roles.
export function verifyRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).send({ error: "Forbidden" });
    }
    next();
  };
}
