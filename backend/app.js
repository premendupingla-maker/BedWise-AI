const express = require("express");
const cors = require("cors");
const authRoutes = require("./routes/authRoutes");
const bedRoutes = require("./routes/bedRoutes");
const patientRoutes = require("./routes/patientRoutes");
const {
  AppError,
  notFound,
  errorHandler,
} = require("./middleware/errorMiddleware");

function parseAllowedOrigins() {
  const raw =
    process.env.CLIENT_ORIGIN ||
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5500,http://127.0.0.1:5500";
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function createApp() {
  const app = express();
  const allowedOrigins = parseAllowedOrigins();

  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser tools (curl/Postman/tests) without an Origin header
        if (!origin) {
          return callback(null, true);
        }
        if (allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(
          new AppError(403, `CORS policy blocked origin: ${origin}`)
        );
      },
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    })
  );

  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => {
    res.status(200).json({
      success: true,
      status: "ok",
      service: "bedwise-ai-backend",
    });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/beds", bedRoutes);
  app.use("/api/patients", patientRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
