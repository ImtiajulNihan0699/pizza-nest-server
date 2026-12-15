
const verifyAdmin = (req, res, next) => {
  // Check whether the authenticated user is an admin.
  if (req.user?.role !== "admin") {
    return res.status(403).send({
      msg: "You are not an admin! You do not have permission to perform this action.",
    });
  }

  // Allow the admin to continue.
  next();
};

export default verifyAdmin;

