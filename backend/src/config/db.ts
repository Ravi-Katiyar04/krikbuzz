import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';

const LOOPBACK_DNS = new Set(['127.0.0.1', '::1', '0.0.0.0']);

const ensureSrvDnsServers = (uri: string): void => {
  if (!uri.startsWith('mongodb+srv://')) {
    return;
  }
  const current = dns.getServers();
  const onlyLoopback = current.length === 0 || current.every((server) => LOOPBACK_DNS.has(server));
  if (onlyLoopback) {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
    console.log('[db] Detected loopback-only Node DNS; using fallback resolvers for mongodb+srv');
  }
};

let listenersRegistered = false;

export const redactMongoUri = (uri: string): string => {
  return uri.replace(/\/\/([^:/@]+):([^@]+)@/, '//$1:***@');
};

const registerConnectionListeners = (): void => {
  if (listenersRegistered) {
    return;
  }
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    console.log(`[db] MongoDB connected (${redactMongoUri(env.mongodbUri)})`);
  });

  mongoose.connection.on('error', (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[db] MongoDB runtime error: ${message}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[db] MongoDB disconnected');
  });
};

export const isDatabaseConnected = (): boolean => mongoose.connection.readyState === 1;

export const connectDatabase = async (options?: {
  uri?: string;
  dbName?: string;
  strict?: boolean;
}): Promise<boolean> => {
  registerConnectionListeners();

  const uri = options?.uri ?? env.mongodbUri;
  const dbName = options?.dbName ?? env.mongodbDbName;

  if (mongoose.connection.readyState === 1) {
    return true;
  }

  try {
    ensureSrvDnsServers(uri);
    await mongoose.connect(uri, {
      ...(dbName ? { dbName } : {}),
      serverSelectionTimeoutMS: env.mongodbServerSelectionTimeoutMs,
      maxPoolSize: env.mongodbMaxPoolSize,
      autoIndex: env.nodeEnv !== 'production',
    });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (options?.strict) {
      throw new Error(`Failed to connect to MongoDB at ${redactMongoUri(uri)}: ${message}`);
    }
    console.warn(
      `[db] MongoDB connection unavailable (${message}). Continuing server startup without an active DB connection.`
    );
    return false;
  }
};

export const disconnectDatabase = async (): Promise<void> => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};
