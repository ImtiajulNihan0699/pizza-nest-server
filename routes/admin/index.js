import { Router } from "express";
import { getDB } from "../../config/db.js";

const router = Router();

// Admin endpoints go here:
// manage users and roles, manage vendors, approve/reject menu items,
// platform data, dashboard data.

router.get("/users", async (req, res) => {
  try {
    const users = await getDB().collection("user").find().toArray();
    res.send({ users });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Internal Server Error" });
  }
});

export default router;
