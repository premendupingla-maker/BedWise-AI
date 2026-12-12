const express = require("express");
const {
  register,
  login,
  getProfile,
  logout,
} = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");
const { authorizeRoles } = require("../middleware/roleMiddleware");

const router = express.Router();

// Public authentication endpoints
router.post("/register", register);
router.post("/login", login);

// Protected JWT authentication endpoints
router.get("/profile", protect, getProfile);
router.post("/logout", protect, logout);

// Role-restricted verification route for administrative access checks
router.get("/admin-check", protect, authorizeRoles("Admin"), (req, res) => {
  res.status(200).json({
    success: true,
    message: "Admin role verified.",
    user: req.user.toSafeJSON(),
  });
});

module.exports = router;
