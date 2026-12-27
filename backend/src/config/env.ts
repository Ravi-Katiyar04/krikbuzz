import dotenv from 'dotenv';

dotenv.config();

const parsePositiveInt = (value: string | undefined, fallback: number, max?: number): number => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return fallback;
  }
  if (max !== undefined && parsed > max) {
    return max;
  }
  return parsed;
};

const parseOrigins = (value: string | undefined, fallback: string): string[] => {
  const raw = value && value.trim().length > 0 ? value : fallback;
  return raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
};

const parseBoolean = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }
  return value.toLowerCase() === 'true' || value === '1';
};

const clientOrigins = parseOrigins(process.env.CLIENT_ORIGIN, 'http://localhost:3000');

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parsePositiveInt(process.env.PORT, 5000, 65535),
  clientOrigins,
  mongodbUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/krikbuzz_live',
  mongodbDbName: process.env.MONGODB_DB_NAME || undefined,
  mongodbServerSelectionTimeoutMs: parsePositiveInt(
    process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
    5000,
    60000
  ),
  mongodbMaxPoolSize: parsePositiveInt(process.env.MONGODB_MAX_POOL_SIZE, 10, 100),
  mongodbAutoSeed: parseBoolean(process.env.MONGODB_AUTO_SEED, false),
  socketCorsOrigins:
    process.env.SOCKET_CORS_ORIGIN && process.env.SOCKET_CORS_ORIGIN.trim().length > 0
      ? parseOrigins(process.env.SOCKET_CORS_ORIGIN, 'http://localhost:3000')
      : clientOrigins,
  socketPath: process.env.SOCKET_PATH ?? '/ws',
  socketRequireAuth: parseBoolean(process.env.SOCKET_REQUIRE_AUTH, true),
  socketPingIntervalMs: Math.max(
    1000,
    parsePositiveInt(process.env.SOCKET_PING_INTERVAL_MS, 25000, 120000)
  ),
  socketPingTimeoutMs: Math.max(
    1000,
    parsePositiveInt(process.env.SOCKET_PING_TIMEOUT_MS, 10000, 60000)
  ),
  socketMaxBufferSize: parsePositiveInt(process.env.SOCKET_MAX_BUFFER_SIZE, 2000, 10000),
  defaultPageLimit: parsePositiveInt(process.env.DEFAULT_PAGE_LIMIT, 20, 100),
  maxPageLimit: parsePositiveInt(process.env.MAX_PAGE_LIMIT, 100, 500),
  jwtSecret: process.env.JWT_SECRET ?? '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '1h',
  bcryptSaltRounds: parsePositiveInt(process.env.BCRYPT_SALT_ROUNDS, 12, 15),
  simulatorAutoStart: parseBoolean(
    process.env.SIMULATOR_AUTO_START,
    (process.env.NODE_ENV ?? 'development') !== 'test'
  ),
  simulatorIntervalMs: Math.max(
    500,
    parsePositiveInt(process.env.SIMULATOR_INTERVAL_MS, 3000, 60000)
  ),
  simulatorLockTtlMs: Math.max(
    3000,
    parsePositiveInt(process.env.SIMULATOR_LOCK_TTL_MS, 10000, 120000)
  ),
  chatRateLimitMax: parsePositiveInt(process.env.CHAT_RATE_LIMIT_MAX, 5, 100),
  chatRateLimitWindowMs: Math.max(
    1000,
    parsePositiveInt(process.env.CHAT_RATE_LIMIT_WINDOW_MS, 10000, 300000)
  ),
  apiRateLimitMax: parsePositiveInt(process.env.API_RATE_LIMIT_MAX, 200, 5000),
  apiRateLimitWindowMs: Math.max(
    1000,
    parsePositiveInt(process.env.API_RATE_LIMIT_WINDOW_MS, 60000, 600000)
  ),
  authRateLimitMax: parsePositiveInt(process.env.AUTH_RATE_LIMIT_MAX, 25, 500),
  authRateLimitWindowMs: Math.max(
    1000,
    parsePositiveInt(process.env.AUTH_RATE_LIMIT_WINDOW_MS, 900000, 3600000)
  ),
  askRateLimitMax: parsePositiveInt(process.env.ASK_RATE_LIMIT_MAX, 20, 500),
  askRateLimitWindowMs: Math.max(
    1000,
    parsePositiveInt(process.env.ASK_RATE_LIMIT_WINDOW_MS, 60000, 600000)
  ),
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
  geminiModerationTimeoutMs: Math.max(
    500,
    parsePositiveInt(process.env.GEMINI_MODERATION_TIMEOUT_MS, 4000, 15000)
  ),
  geminiAiTimeoutMs: Math.max(500, parsePositiveInt(process.env.GEMINI_AI_TIMEOUT_MS, 5000, 30000)),
  geminiAiMaxRetries: Math.min(3, Math.max(0, Number(process.env.GEMINI_AI_MAX_RETRIES ?? 1) || 0)),
  geminiCommentaryEnabled: parseBoolean(
    process.env.GEMINI_COMMENTARY_ENABLED,
    (process.env.NODE_ENV ?? 'development') !== 'test'
  ),
  geminiQaCacheTtlMs: Math.max(
    1000,
    parsePositiveInt(process.env.GEMINI_QA_CACHE_TTL_MS, 15000, 300000)
  ),
} as const;

export const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET ?? env.jwtSecret;
  if (!secret || secret.trim().length < 32) {
    throw new Error(
      'JWT_SECRET environment variable must be configured with at least 32 characters'
    );
  }
  return secret;
};
