const express = require("express");
const {
  listBeds,
  listAvailableBeds,
  getBedById,
  createBed,
  updateBed,
} = require("../controllers/bedController");
const { protect } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");

const router = express.Router();

// All bed routes require authenticated hospital staff
router.use(protect);

router.get("/", listBeds);
router.get("/available", listAvailableBeds);
router.get("/:id", getBedById);

// Registering or updating bed inventory is restricted to Admin, Doctor, and Nurse
router.post("/", authorizeRoles("Admin", "Doctor", "Nurse"), createBed);
router.put("/:id", authorizeRoles("Admin", "Doctor", "Nurse"), updateBed);

module.exports = router;
