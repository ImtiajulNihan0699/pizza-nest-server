
import { Router } from "express";
import { getDB } from "../../config/db.js";
import { verifyToken, verifyRole } from "../../middleware/auth.js";

const router = Router();

// GET: Fetch the logged-in vendor's menu items
router.get(
  "/menu",
  verifyToken,
  verifyRole("vendor"),
  async (req, res) => {
    try {
      const vendorId = req.user.id;

      const db = getDB();

      const menuItems = await db
        .collection("menuItems")
        .find({ vendorId })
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
  }
);

// POST: Add a new menu item
router.post(
  "/menu",
  verifyToken,
  verifyRole("vendor"),
  async (req, res) => {
    try {
      const { name, description, price, category, image } = req.body;

      if (
        !name?.trim() ||
        !description?.trim() ||
        !category?.trim() ||
        !image?.trim() ||
        price === undefined ||
        price === null ||
        price === ""
      ) {
        return res.status(400).json({
          success: false,
          message: "Please provide all required menu item fields.",
        });
      }

      const numericPrice = Number(price);

      if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
        return res.status(400).json({
          success: false,
          message: "Please provide a valid price.",
        });
      }

      const vendorId = req.user.id;

      const newMenuItem = {
        name: name.trim(),
        description: description.trim(),
        price: numericPrice,
        category: category.trim(),
        image: image.trim(),
        vendorId,
        status: "pending",
        isActive: true,
        createdAt: new Date(),
      };

      const db = getDB();

      const result = await db
        .collection("menuItems")
        .insertOne(newMenuItem);

      return res.status(201).json({
        success: true,
        message: "Menu item submitted successfully for approval.",
        data: {
          _id: result.insertedId,
          ...newMenuItem,
        },
      });
    } catch (error) {
      console.error("Error adding menu item:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to add menu item.",
      });
    }
  }
);

export default router;
