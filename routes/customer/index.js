import { Router } from "express";
import verifyToken from "../../middleware/verifyToken.js";
import verifyRole from "../../middleware/verifyRole.js";
import { getDB } from "../../config/db.js";
import { ObjectId } from "mongodb";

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


// GET: Fetch one approved and active menu item by ID.
router.get("/menu/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid menu item ID.",
      });
    }

    const db = getDB();

    const menuItem = await db.collection("menuItems").findOne({
      _id: new ObjectId(id),
      isActive: true,
      status: "approved",
    });

    if (!menuItem) {
      return res.status(404).json({
        success: false,
        message: "Menu item not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Menu item fetched successfully.",
      data: menuItem,
    });
  } catch (error) {
    console.error("Error fetching menu item:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch menu item.",
    });
  }
});
// GET: Fetch orders belonging to a customer.
router.get("/orders", verifyToken, verifyRole("customer"), async (req, res) => {
  try {
    const db = getDB();
    const customerId = req.user.id;

    if (!customerId) {
      return res.status(400).json({
        success: false,
        message: "Customer ID is required.",
      });
    }

    const orders = await db
      .collection("orders")
      .find({
        customerId: customerId.toString(),
        orderStatus: { $ne: "rejected" },
      })
      .sort({ createdAt: -1 })
      .toArray();

    return res.status(200).json({
      success: true,
      message: "Customer orders fetched successfully.",
      data: orders,
    });
  } catch (error) {
    console.error("Fetch customer orders error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not fetch customer orders.",
    });
  }
});
export default router;
