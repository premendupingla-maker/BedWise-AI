const express = require("express");
const {
  createPatient,
  listPatients,
  getPatientById,
  updatePatient,
  deletePatient,
} = require("../controllers/patientController");
const { protect } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");

const router = express.Router();

// All patient routes require authenticated hospital staff
router.use(protect);

router.post("/", createPatient);
router.get("/", listPatients);
router.get("/:id", getPatientById);
router.put("/:id", updatePatient);
router.delete("/:id", authorizeRoles("Admin"), deletePatient);

module.exports = router;
