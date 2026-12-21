import mongoose from 'mongoose';
import { env } from './env.js';

export const connectDatabase = async (): Promise<boolean> => {
  try {
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 3000,
    });
    console.log('[db] Connected to MongoDB');
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `[db] MongoDB connection unavailable (${message}). Continuing server startup without an active DB connection.`
    );
    return false;
  }
};

export const disconnectDatabase = async (): Promise<void> => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    console.log('[db] Disconnected from MongoDB');
  }
};
