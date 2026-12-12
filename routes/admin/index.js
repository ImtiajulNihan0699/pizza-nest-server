import { Router } from "express";
import { getDB } from "../../config/db.js";
import { verifyToken, verifyRole } from "../../middleware/auth.js";

const router = Router();

// Admin endpoints go here:
// manage users and roles, manage vendors, approve/reject menu items,
// platform data, dashboard data.

// GET: Every registered user, for the admin user-management page.
router.get("/users", verifyToken, verifyRole("admin"), async (req, res) => {
  try {
    const db = getDB();

    const users = await db
      .collection("user")
      .find()
      .sort({ createdAt: -1 })
      .toArray();

    return res.status(200).json({
      success: true,
      message: "Users fetched successfully.",
      data: users,
    });
  } catch (error) {
    console.error("Error fetching users:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch users.",
    });
  }
});

export default router;
