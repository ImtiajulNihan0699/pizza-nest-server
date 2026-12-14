import { Router } from "express";
import verifyToken from "../../middleware/verifyToken.js";
import verifyRole from "../../middleware/verifyRole.js";
import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { getStripe } from "../../config/stripe.js";

const router = Router();

// How many menu items a vendor on the free plan may have in total.
const FREE_ITEM_LIMIT = 3;

// Reads the plan straight from the database, so the frontend can never fake it.
async function getVendorPlan(vendorId) {
  const db = getDB();

  const user = await db
    .collection("user")
    .findOne({ _id: new ObjectId(vendorId) });

  const premium = user?.premium === true;

  // Counts every item the vendor has ever created. It is stored on the user
  // document and never goes down, so deleting an item does not hand the free
  // slot back. Vendors from before this counter existed start from the items
  // they already have.
  const itemCount =
    user?.menuItemsCreated ??
    (await db.collection("menuItems").countDocuments({ vendorId }));

  return {
    premium,
    itemCount,
    limit: FREE_ITEM_LIMIT,
    canAddItem: premium || itemCount < FREE_ITEM_LIMIT,
  };
}

// GET: The vendor's plan and how much of the free plan they have used.
router.get("/subscription", verifyToken, verifyRole("vendor"), async (req, res) => {
  try {
    const vendorId = req.user.id;

    const plan = await getVendorPlan(vendorId);

    return res.status(200).json({
      success: true,
      message: "Subscription status fetched successfully.",
      data: plan,
    });
  } catch (error) {
    console.error("Error fetching subscription status:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch subscription status.",
    });
  }
});

// POST: Start a Stripe Checkout Session for the Premium subscription.
// The price always comes from .env, never from the frontend.
router.post("/subscription/checkout", verifyToken, verifyRole("vendor"), async (req, res) => {
  try {
    const vendorId = req.user.id;

    if (!process.env.STRIPE_PRICE_ID) {
      console.error("STRIPE_PRICE_ID is missing in .env");

      return res.status(500).json({
        success: false,
        message: "Subscription is not configured yet.",
      });
    }

    const clientUrl = process.env.CLIENT_URL || "http://localhost:3000";

    const session = await getStripe().checkout.sessions.create({
      // A one-off payment, because the Premium price is a one-time $50 that
      // unlocks unlimited menu items for good. "subscription" mode would need a
      // recurring price, and Stripe refuses a one-time price there.
      mode: "payment",
      line_items: [{ price: process.env.STRIPE_PRICE_ID, quantity: 1 }],
      customer_email: req.user.email,
      // The webhook reads this to know whose Premium to switch on.
      metadata: { userId: vendorId },
      // Your success page is src/app/success/page.tsx, and it needs the
      // session id to confirm the payment with Stripe.
      success_url: `${clientUrl}/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/dashboard/vendor/subscription?canceled=true`,
    });

    console.log(
      "Checkout session created:",
      session.id,
      "for vendor:",
      vendorId
    );

    return res.status(200).json({
      success: true,
      message: "Checkout session created.",
      data: { url: session.url, sessionId: session.id },
    });
  } catch (error) {
    console.error("Error creating checkout session:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to start checkout.",
    });
  }
});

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

      // The real check. A free vendor stops at three items, however they got
      // here, and the frontend is told to send them to the subscription page.
      const plan = await getVendorPlan(vendorId);

      if (!plan.canAddItem) {
        return res.status(403).json({
          success: false,
          upgradeRequired: true,
          message:
            "You have reached your free plan limit. Please upgrade to Premium to add more menu items.",
        });
      }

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

      // Mark one free slot as used. This never goes back down.
      await db
        .collection("user")
        .updateOne(
          { _id: new ObjectId(vendorId) },
          { $set: { menuItemsCreated: plan.itemCount + 1 } }
        );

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


// PUT: Update an existing menu item
router.put("/menu/:id", verifyToken, verifyRole("vendor"), async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, price, category, image } = req.body;

    // The owner comes from the verified token, never from the request body,
    // so nobody can edit another vendor's item by sending their id.
    const vendorId = req.user.id;

    // Validate menu item ID
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid menu item ID.",
      });
    }

    // Validate required fields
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

    if (!vendorId || !ObjectId.isValid(vendorId)) {
      return res.status(400).json({
        success: false,
        message: "Valid vendor ID is required.",
      });
    }

    const db = getDB();

    const result = await db.collection("menuItems").updateOne(
      {
        _id: new ObjectId(id),
        vendorId,
      },
      {
        $set: {
          name: name.trim(),
          description: description.trim(),
          price: numericPrice,
          category: category.trim(),
          image: image.trim(),
        },
      },
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Menu item not found or you don't own this item.",
      });
    }

    const updatedItem = await db.collection("menuItems").findOne({
      _id: new ObjectId(id),
      vendorId,
    });

    return res.status(200).json({
      success: true,
      message: "Menu item updated successfully.",
      data: updatedItem,
    });
  } catch (error) {
    console.error("Error updating menu item:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update menu item.",
    });
  }
});


// DELETE: Remove a menu item belonging to the vendor.
router.delete("/menu/:id", verifyToken, verifyRole("vendor"), async (req, res) => {
  try {
    const { id } = req.params;
    const vendorId = req.user.id;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        error: "Invalid menu item ID.",
      });
    }

    if (!vendorId || !ObjectId.isValid(vendorId)) {
      return res.status(400).send({
        error: "Valid vendor ID is required.",
      });
    }

    const db = getDB();

    const result = await db.collection("menuItems").deleteOne({
      _id: new ObjectId(id),
      vendorId: vendorId,
    });

    if (result.deletedCount === 0) {
      return res.status(404).send({
        error: "Menu item not found or you don't own this item.",
      });
    }

    return res.status(200).send({
      success: true,
      message: "Menu item deleted successfully.",
    });
  } catch (error) {
    console.error("Delete menu item error:", error);

    return res.status(500).send({
      error: "Failed to delete menu item.",
    });
  }
});


// POST: Confirm a Checkout session with Stripe, then switch Premium on.
// Premium is NOT granted just because the success page was opened: the payment
// is re-read from Stripe here, and only a session that Stripe itself reports as
// paid, and that carries this vendor's id in its metadata, is accepted.
// The webhook does the same thing, so whichever arrives first wins and the
// second one changes nothing.
router.post(
  "/payments/checkout-verify",
  verifyToken,
  verifyRole("vendor"),
  async (req, res) => {
    try {
      const { sessionId } = req.body;

      if (!sessionId) {
        return res.status(400).json({
          success: false,
          message: "Session ID is required",
        });
      }

      const {
        status,
        payment_status,
        customer_email,
        metadata,
        payment_intent,
      } = await getStripe().checkout.sessions.retrieve(sessionId);

      // The session must belong to the logged-in vendor, so nobody can send
      // somebody else's session id and take their Premium.
      if (metadata?.userId !== req.user.id) {
        console.error(
          "checkout-verify: session",
          sessionId,
          "belongs to",
          metadata?.userId,
          "but was sent by",
          req.user.id
        );

        return res.status(403).json({
          success: false,
          message: "This payment does not belong to you",
        });
      }

      const vendorUserId = req.user.id;

      if (status !== "complete" || payment_status !== "paid") {
        console.log(
          "checkout-verify: session",
          sessionId,
          "not paid. status:",
          status,
          "payment_status:",
          payment_status
        );

        return res.status(400).json({
          success: false,
          message: "Payment verification failed",
        });
      }

      const db = getDB();

      // Save the payment once. Opening the success page twice, or the webhook
      // arriving as well, must not create a second document.
      await db.collection("payment").updateOne(
        { sessionId },
        {
          $setOnInsert: {
            sessionId,
            userId: vendorUserId,
            customer_email,
            payment_status,
            payment_intent,
            payment_date: new Date(),
          },
        },
        { upsert: true }
      );

      // The metadata id is the vendor's _id as a string.
      const vendorId = ObjectId.isValid(vendorUserId)
        ? new ObjectId(vendorUserId)
        : vendorUserId;

      const updateResult = await db
        .collection("user")
        .updateOne(
          { _id: vendorId },
          { $set: { premium: true, premiumActivatedAt: new Date() } }
        );

      console.log("checkout-verify: premium update for", vendorUserId, {
        matched: updateResult.matchedCount,
        modified: updateResult.modifiedCount,
      });

      if (updateResult.matchedCount === 0) {
        return res.status(500).json({
          success: false,
          message: "Could not find your vendor account to upgrade.",
        });
      }

      // Read the plan back, so the page shows what the database really says.
      const plan = await getVendorPlan(vendorUserId);

      return res.status(200).json({
        success: true,
        message: "Payment verified successfully",
        data: plan,
      });
    } catch (error) {
      console.error("Error verifying payment:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to verify payment.",
      });
    }
  }
);


// GET: Fetch orders received by this vendor.
router.get("/orders", verifyToken, verifyRole("vendor"), async (req, res) => {
  try {
    const vendorId = req.user.id;

    if (!vendorId) {
      return res.status(400).json({
        success: false,
        message: "Vendor ID is required.",
      });
    }

    const db = getDB();

    const orders = await db
      .collection("orders")
      .find({ vendorId: vendorId.toString() })
      .sort({ createdAt: -1 })
      .toArray();

    return res.status(200).json({
      success: true,
      message: "Vendor orders fetched successfully.",
      data: orders,
    });
  } catch (error) {
    console.error("Error fetching vendor orders:", error);

    return res.status(500).json({
      success: false,
      message: "Could not fetch vendor orders.",
    });
  }
});


// PATCH: Approve a customer order.
router.patch("/orders/:id/approve", verifyToken, verifyRole("vendor"), async (req, res) => {
  try {
    const { id } = req.params;
    const vendorId = req.user.id;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID.",
      });
    }

    if (!vendorId) {
      return res.status(400).json({
        success: false,
        message: "Vendor ID is required.",
      });
    }

    const db = getDB();

    const result = await db.collection("orders").updateOne(
      {
        _id: new ObjectId(id),
        vendorId: vendorId.toString(),
        orderStatus: "pending",
      },
      {
        $set: {
          orderStatus: "completed",
          updatedAt: new Date(),
        },
      },
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Pending order not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Order approved successfully.",
    });
  } catch (error) {
    console.error("Error approving order:", error);

    return res.status(500).json({
      success: false,
      message: "Could not approve order.",
    });
  }
});


// PATCH: Reject a customer order.
router.patch("/orders/:id/reject", verifyToken, verifyRole("vendor"), async (req, res) => {
  try {
    const { id } = req.params;
    const vendorId = req.user.id;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID.",
      });
    }

    if (!vendorId) {
      return res.status(400).json({
        success: false,
        message: "Vendor ID is required.",
      });
    }

    const db = getDB();

    const result = await db.collection("orders").updateOne(
      {
        _id: new ObjectId(id),
        vendorId: vendorId.toString(),
        orderStatus: "pending",
      },
      {
        $set: {
          orderStatus: "rejected",
          updatedAt: new Date(),
        },
      },
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Pending order not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Order rejected successfully.",
    });
  } catch (error) {
    console.error("Error rejecting order:", error);

    return res.status(500).json({
      success: false,
      message: "Could not reject order.",
    });
  }
});



export default router;
