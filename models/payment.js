// "payment" collection.
// One document per vendor Premium subscription payment.
// Stripe is used for vendor Premium subscriptions only, not for customer
// pizza orders.
import { getDB } from "../../config/db.js";
import { PAYMENT_COLLECTION } from "../../models/payment.js";

router.post("/subscribe", async (req, res) => {
  await getDB().collection(PAYMENT_COLLECTION).insertOne({ ... });
});

// Payments Related APIs

router.post("/payments/checkout-verify", async (req, res) => {
  const { sessionId } = req.body;

  if (!sessionId) {
    return res.send({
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
  } = await stripe.checkout.sessions.retrieve(sessionId);

  // 1. Check if this is a used session
  // 2. Check if the session ID belongs to the currently logged-in user
  // 3. Insert sessionId into the payment Collection
  // 4. Update user information as a premium user

  if (status === "complete" && payment_status === "paid") {
    const sessionQuery = { sessionId };

    const existingPayment = await paymentCollection.findOne(sessionQuery);

    if (existingPayment) {
      return res.send({
        success: false,
        message: "Payment already verified",
      });
    }

    const payment = {
      sessionId,
      status,
      payment_status,
      customer_email,
      userId: metadata.userId,
      payment_date: new Date(),
      payment_intent,
    };

    const result = await paymentCollection.insertOne(payment);

    // Update the user table
    const query = {
      _id: new ObjectId(metadata.userId),
    };

    console.log("Updating user to premium:", query);

    const updatedDoc = {
      $set: {
        premium: true,
      },
    };

    const updateResult = await users.updateOne(query, updatedDoc);

    res.send({
      success: true,
      result,
      updateResult,
    });

    return;
  }

  res.send({
    success: false,
    message: "Payment verification failed",
  });
});

//
// {
//   _id,                      // ObjectId
//   userId,                   // string    - _id of the vendor in "user"
//   email,                    // string    - vendor email
//   amount,                   // number    - amount charged
//   currency,                 // string    - e.g. "usd"
//   plan,                     // string    - "premium"
//   status,                   // string    - "pending" | "paid" | "failed"
//   stripeSessionId,          // string    - Stripe Checkout Session id
//   stripePaymentIntentId,    // string    - Stripe PaymentIntent id
//   createdAt,                // Date      - when checkout started
//   paidAt,                   // Date      - when the webhook confirmed payment
// }

export const PAYMENT_COLLECTION = "payment";
