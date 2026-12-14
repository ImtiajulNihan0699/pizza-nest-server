import { Router } from "express";
import verifyToken from "../../middleware/verifyToken.js";
import verifyRole from "../../middleware/verifyRole.js";
import { getDB } from "../../config/db.js";
import { ObjectId } from "mongodb";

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

// PATCH: Update a registered user's role.
router.patch("/users/:id/role", verifyToken, verifyRole("admin"), async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user id.",
      });
    }

    const allowedRoles = ["admin", "vendor", "customer"];

    if (!allowedRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Role must be admin, vendor or customer.",
      });
    }

    const db = getDB();

    const result = await db.collection("user").updateOne(
      { _id: new ObjectId(id) },
      {
        $set: {
          role,
          updatedAt: new Date(),
        },
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "User role updated successfully.",
      data: { _id: id, role },
    });
  } catch (error) {
    console.error("Error updating user role:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update user role.",
    });
  }
});

// GET: Fetch all vendor payment transactions for the admin.
router.get(
  "/transactions",
  verifyToken,
  verifyRole("admin"),
  async (req, res) => {
    try {
      const db = getDB();

      const payments = await db
        .collection("payment")
        .find()
        .sort({ payment_date: -1 })
        .toArray();

      // Collect vendor IDs from the payment records.
      const vendorIds = payments
        .map((payment) => payment.userId)
        .filter((id) => ObjectId.isValid(id))
        .map((id) => new ObjectId(id));

      // Fetch the corresponding vendor information.
      const vendors = await db
        .collection("user")
        .find(
          { _id: { $in: vendorIds } },
          {
            projection: {
              name: 1,
              email: 1,
            },
          }
        )
        .toArray();

      // Attach vendor information to each payment.
      const transactions = payments.map((payment) => {
        const vendor = vendors.find(
          (user) => user._id.toString() === payment.userId
        );

        return {
          ...payment,
          vendorName: vendor?.name || "Unknown Vendor",
          vendorEmail: vendor?.email || payment.customer_email,
        };
      });

      return res.status(200).json({
        success: true,
        message: "Transactions fetched successfully.",
        data: transactions,
      });
    } catch (error) {
      console.error("Error fetching transactions:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to fetch transactions.",
      });
    }
  }
);


// GET: Every menu item from every vendor, for the admin approval page.
router.get("/menu", verifyToken, verifyRole("admin"), async (req, res) => {
  try {
    const db = getDB();

    const menuItems = await db
      .collection("menuItems")
      .find()
      .sort({ createdAt: -1 })
      .toArray();

    return res.status(200).json({
      success: true,
      message: "Menu items fetched successfully.",
      data: menuItems,
    });
  } catch (error) {
    console.error("Error fetching menu items for admin:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch menu items.",
    });
  }
});

// PATCH: Approve or reject one menu item. Only an approved item is shown on
// the public Browse Menu page, so this is what makes a new pizza go live.
router.patch("/menu/:id", verifyToken, verifyRole("admin"), async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid menu item id.",
      });
    }

    const allowed = ["approved", "rejected", "pending"];

    if (!allowed.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be approved, rejected or pending.",
      });
    }

    const db = getDB();

    const result = await db
      .collection("menuItems")
      .updateOne({ _id: new ObjectId(id) }, { $set: { status } });

    if (result.matchedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Menu item not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Menu item ${status}.`,
      data: { _id: id, status },
    });
  } catch (error) {
    console.error("Error updating menu item status:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update the menu item.",
    });
  }
});

export default router;
