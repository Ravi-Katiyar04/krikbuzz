import dotenv from 'dotenv';

dotenv.config();

const parsePort = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : fallback;
};

const parseOrigins = (value: string | undefined, fallback: string): string[] => {
  const raw = value && value.trim().length > 0 ? value : fallback;
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parsePort(process.env.PORT, 5000),
  clientOrigins: parseOrigins(process.env.CLIENT_ORIGIN, 'http://localhost:3000'),
  mongodbUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/krikbuzz_live',
  socketCorsOrigins: parseOrigins(process.env.SOCKET_CORS_ORIGIN, 'http://localhost:3000'),
} as const;
