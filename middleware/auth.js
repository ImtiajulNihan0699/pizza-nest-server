// Shared authentication and role-based authorization middleware.
// Apply these to protected endpoints, e.g.:
//   router.get("/orders", verifyToken, verifyRole("vendor"), async (req, res) => { ... });

import { ObjectId } from "mongodb";
import { getDB } from "../config/db.js";

// The client sends the Better Auth session token as "Authorization: Bearer <token>".
// Better Auth saves every login in the "session" collection of the same
// database, so we look the token up there to find out who is calling.
export async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).send({ error: "Unauthorized" });
  }

  try {
    const db = getDB();

    const session = await db.collection("session").findOne({ token });

    if (!session) {
      return res.status(401).send({ error: "Unauthorized" });
    }

    if (session.expiresAt < new Date()) {
      return res.status(401).send({ error: "Session expired. Please sign in again." });
    }

    // session.userId is saved as a string, but user._id is an ObjectId.
    const userId = ObjectId.isValid(session.userId)
      ? new ObjectId(session.userId)
      : session.userId;

    const user = await db.collection("user").findOne({ _id: userId });

    if (!user) {
      return res.status(401).send({ error: "Unauthorized" });
    }

    // The role comes from the database, never from the request, so nobody can
    // send a fake role in the header.
    req.user = {
      id: String(user._id),
      email: user.email,
      role: user.role,
    };

    next();
  } catch (error) {
    console.error("Token verification failed:", error);
    return res.status(500).send({ error: "Internal Server Error" });
  }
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
