import 'dotenv/config';
import mongoose from 'mongoose';
import { seedDemoAdmissions } from '../src/db/demoAdmissions.js';

if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is required to seed demo admissions.');
  process.exitCode = 1;
} else {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const result = await seedDemoAdmissions();
    console.info(JSON.stringify({ message: 'Synthetic demo admissions seeded.', ...result }));
  } catch (error) {
    console.error(`Failed to seed demo admissions: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}