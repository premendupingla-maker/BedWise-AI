import mongoose from 'mongoose';

export async function runWithOptionalTransaction(work) {
  if (mongoose.connection.readyState !== 1) {
    return work(null);
  }

  let session = null;
  try {
    session = await mongoose.startSession();
  } catch {
    return work(null);
  }

  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (error) {
    const message = String(error?.message || '');
    const isUnsupportedStandalone =
      error?.code === 20 ||
      message.includes('Transaction numbers are only allowed on a replica set') ||
      message.includes('sessions are not supported');

    if (isUnsupportedStandalone) {
      return work(null);
    }
    throw error;
  } finally {
    await session.endSession();
  }
}
