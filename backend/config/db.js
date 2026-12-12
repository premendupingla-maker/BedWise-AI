const mongoose = require("mongoose");

/**
 * Connect to the MongoDB `bedwise_ai` database.
 * Requires MONGO_URI to be configured in environment variables.
 */
async function connectDB(uri = process.env.MONGO_URI) {
  if (!uri) {
    throw new Error("MONGO_URI is not defined in environment variables.");
  }

  mongoose.set("strictQuery", true);

  const conn = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
  });

  return conn;
}

module.exports = { connectDB };
