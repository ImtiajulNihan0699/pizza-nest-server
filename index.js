import express from "express";
import cors from "cors";
import "dotenv/config";
import { connectToMongoDB } from "./config/db.js";
import vendorRoutes from "./routes/vendor/index.js";
import customerRoutes from "./routes/customer/index.js";
import adminRoutes from "./routes/admin/index.js";

const app = express();
const port = process.env.PORT || 5000;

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
