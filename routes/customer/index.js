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

    const { search, category } = req.query;

    const filter = {
      isActive: true,
      status: "approved",
    };

    // Escape special regex characters in user input.
    const escapeRegex = (value) =>
      value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    // Apply category filtering.
    if (category && category !== "All") {
      filter.category = {
        $regex: `^${escapeRegex(category.trim())}$`,
        $options: "i",
      };
    }

    // Apply search across item name, description, and category.
    if (search && search.trim()) {
      const searchRegex = {
        $regex: escapeRegex(search.trim()),
        $options: "i",
      };

      filter.$or = [
        { name: searchRegex },
        { description: searchRegex },
        { category: searchRegex },
      ];
    }

    const menuItems = await db
      .collection("menuItems")
      .find(filter)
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
