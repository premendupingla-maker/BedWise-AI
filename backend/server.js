const dotenv = require("dotenv");
const path = require("path");

dotenv.config({ path: path.join(__dirname, ".env") });

const { connectDB } = require("./config/db");
const { createApp } = require("./app");
const { ensureInitialBedsSeeded } = require("./utils/seedBeds");

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  try {
    await connectDB();
    console.log("Connected to MongoDB (bedwise_ai)");

    const seeded = await ensureInitialBedsSeeded();
    console.log(
      `Bed inventory ready (${seeded.total} beds; ${seeded.inserted} newly seeded)`
    );

    const app = createApp();
    const server = app.listen(PORT, () => {
      console.log(`BedWise AI backend listening on http://localhost:${PORT}`);
    });

    const shutdown = () => {
      server.close(() => {
        process.exit(0);
      });
    };

    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (err) {
    console.error("Failed to start BedWise AI backend:", err.message);
    process.exit(1);
  }
}

startServer();
