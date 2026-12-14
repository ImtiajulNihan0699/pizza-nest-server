// Lets the request through only if the role inside the verified JWT is one of
// the roles listed. Use it after verifyToken, which is what fills req.user.
// The role comes from the signed token, never from the request body or query,
// so a vendor cannot call an admin route by sending role: "admin".
const verifyRole =
  (...allowedRoles) =>
  (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "Forbidden. You do not have access to this resource.",
      });
    }

    return next();
  };

export default verifyRole;
