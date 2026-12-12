import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { getStripe } from "../../config/stripe.js";

const router = Router();

// POST: Stripe webhook.
// This is the ONLY place where Premium is switched on or off.
// It is mounted in index.js with express.raw(), because Stripe signs the raw
// request body and express.json() would change it.
router.post("/stripe", async (req, res) => {
  const signature = req.headers["stripe-signature"];

  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    console.error("STRIPE_WEBHOOK_SECRET is missing in .env, so webhooks cannot be verified.");

    return res.status(500).send("Webhook secret is not configured.");
  }

  let event;

  // Make sure the request really came from Stripe.
  try {
    event = getStripe().webhooks.constructEvent(
      req.body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    console.error("Stripe webhook signature check failed:", error.message);

    return res.status(400).send(`Webhook Error: ${error.message}`);
  }

  console.log("Stripe webhook received:", event.type, event.id);

  try {
    const db = getDB();
    const users = db.collection("user");

    // The subscription payment went through.
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const userId = session.metadata?.userId;

      if (!userId) {
        console.error("Checkout session has no userId in metadata:", session.id);

        return res.status(200).json({ received: true });
      }

      // Save the payment. Stripe can send the same event more than once, so
      // upsert on sessionId keeps it to one document.
      await db.collection("payment").updateOne(
        { sessionId: session.id },
        {
          $setOnInsert: {
            sessionId: session.id,
            userId,
            customer_email: session.customer_details?.email,
            amount_total: session.amount_total,
            currency: session.currency,
            payment_status: session.payment_status,
            stripeCustomerId: session.customer,
            stripeSubscriptionId: session.subscription,
            payment_date: new Date(),
          },
        },
        { upsert: true }
      );

      if (session.payment_status === "paid") {
        // metadata.userId is the vendor's _id as a string.
        const vendorId = ObjectId.isValid(userId)
          ? new ObjectId(userId)
          : userId;

        const updateResult = await users.updateOne(
          { _id: vendorId },
          {
            $set: {
              premium: true,
              premiumActivatedAt: new Date(),
              stripeCustomerId: session.customer,
              stripeSubscriptionId: session.subscription,
            },
          }
        );

        console.log("Premium turned ON for user:", userId, {
          matched: updateResult.matchedCount,
          modified: updateResult.modifiedCount,
        });

        if (updateResult.matchedCount === 0) {
          console.error(
            "No user matched _id",
            userId,
            "- the id in Stripe metadata does not exist in MongoDB."
          );
        }
      }
    }

    // The subscription was cancelled, expired or went unpaid, so Premium goes
    // away. The vendor is found by the Stripe customer id saved above.
    if (
      event.type === "customer.subscription.deleted" ||
      event.type === "customer.subscription.updated"
    ) {
      const subscription = event.data.object;

      const stillActive =
        subscription.status === "active" || subscription.status === "trialing";

      if (!stillActive) {
        const revokeResult = await users.updateOne(
          { stripeCustomerId: subscription.customer },
          { $set: { premium: false } }
        );

        console.log("Premium turned OFF for customer:", subscription.customer, {
          matched: revokeResult.matchedCount,
          modified: revokeResult.modifiedCount,
          reason: subscription.status,
        });
      }
    }

    // A recurring payment failed, so Premium is taken away until it is paid.
    // Only fires once you move to a recurring price; a one-time payment has no
    // invoices.
    if (event.type === "invoice.payment_failed") {
      const invoice = event.data.object;

      const failResult = await users.updateOne(
        { stripeCustomerId: invoice.customer },
        { $set: { premium: false } }
      );

      console.log(
        "Premium turned OFF after a failed payment:",
        invoice.customer,
        {
          matched: failResult.matchedCount,
          modified: failResult.modifiedCount,
        }
      );
    }

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error("Error handling Stripe webhook:", error);

    return res.status(500).json({ received: false });
  }
});

export default router;
