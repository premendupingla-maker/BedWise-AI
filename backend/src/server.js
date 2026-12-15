import 'dotenv/config';
import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './db/connection.js';
import { seedInitialBeds } from './db/seedBeds.js';
import { createApp } from './app.js';

async function startServer() {
  let config;
  try {
    config = loadConfig(process.env);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  try {
    await connectDatabase(config.mongoUri);
    await seedInitialBeds();
  } catch (error) {
    const safeMessage = String(error?.message || 'Unknown connection error').replace(
      /mongodb(\+srv)?:\/\/[^@\s]+@/gi,
      'mongodb$1://[redacted]@'
    );
    console.error(`Failed to connect to MongoDB: ${safeMessage}`);
    process.exit(1);
  }

  const app = createApp({ config });
  const server = app.listen(config.port, () => {
    console.info(
      JSON.stringify({
        level: 'info',
        timestamp: new Date().toISOString(),
        message: 'BedWise AI backend listening',
        port: config.port,
        env: config.nodeEnv,
      })
    );
  });

  const shutdown = async (signal) => {
    console.info(
      JSON.stringify({
        level: 'info',
        timestamp: new Date().toISOString(),
        message: `Received ${signal}, shutting down gracefully`,
      })
    );
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
