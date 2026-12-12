import { Router } from "express";
import { getDB } from "../../config/db.js";

const router = Router();

// Customer endpoints go here:
// browse/search approved menu items, place and view orders, own profile.

// GET: Every approved, active menu item, from all vendors.
// Public on purpose: this is what the Browse Menu page shows to visitors.
router.get("/menu", async (req, res) => {
  try {
    const db = getDB();

    const menuItems = await db
      .collection("menuItems")
      .find({ isActive: true, status: "approved" })
      .sort({ createdAt: -1 })
      .toArray();

    return res.status(200).json({
      success: true,
      message: "Menu items fetched successfully.",
      data: menuItems,
    });
  } catch (error) {
    console.error("Error fetching menu items:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch menu items.",
    });
  }
});

export default router;
