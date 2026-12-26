import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { createSlidingWindowRateLimiter } from './middleware/apiRateLimit.js';
import { compressJson } from './middleware/compressJson.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { sanitizeRequest } from './middleware/sanitize.js';
import apiRouter from './routes/index.js';
import { ApiError } from './utils/apiError.js';

export const apiRateLimiter = createSlidingWindowRateLimiter({
  keyPrefix: 'api',
  maxRequests: env.apiRateLimitMax,
  windowMs: env.apiRateLimitWindowMs,
  skip: (req) => req.path === '/health',
  message: 'API rate limit exceeded. Please slow down and try again shortly.',
});

export const createApp = (): express.Express => {
  const app = express();
  const allowedOrigins = new Set(env.clientOrigins);

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow server-to-server requests, curl, and health checks without an Origin header
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(ApiError.forbidden(`Origin '${origin}' is not allowed by CORS policy`));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));
  app.use(sanitizeRequest);
  app.use(compressJson);

  app.get('/', (_req, res) => {
    res.status(200).json({
      name: 'Krikbuzz Live API',
      status: 'running',
      health: '/api/health',
    });
  });

  app.use('/api', apiRateLimiter.middleware, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
