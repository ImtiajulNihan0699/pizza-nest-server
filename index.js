import express from "express";
import cors from "cors";
import "dotenv/config";
import { connectToMongoDB } from "./config/db.js";
import vendorRoutes from "./routes/vendor/index.js";
import customerRoutes from "./routes/customer/index.js";
import adminRoutes from "./routes/admin/index.js";
import webhookRoutes from "./routes/webhook/index.js";

const app = express();
const port = process.env.PORT || 5000;

// Stripe signs the raw request body, so the webhook must be mounted BEFORE
// express.json() and must use express.raw(). Do not move this line down.
app.use("/api/webhook", express.raw({ type: "application/json" }), webhookRoutes);

app.use(express.json());
app.use(cors());

// Connect to MongoDB once, before the server starts accepting requests.
await connectToMongoDB();

app.get("/", (req, res) => {
  res.send({ message: "Hello World!" });
});

app.use("/api/vendor", vendorRoutes);
app.use("/api/customer", customerRoutes);
app.use("/api/admin", adminRoutes);

app.listen(port, () => {
  console.log(`Example app listening on port ${port}`);
});
