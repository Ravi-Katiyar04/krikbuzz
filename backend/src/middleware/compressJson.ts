import zlib from 'node:zlib';
import type { NextFunction, Request, Response } from 'express';

const MIN_COMPRESS_BYTES = 1024;

/**
 * Lightweight zero-dependency gzip compression middleware for JSON API responses
 * larger than 1 KB when the client advertises `Accept-Encoding: gzip`.
 */
export const compressJson = (req: Request, res: Response, next: NextFunction): void => {
  const acceptEncoding = req.headers['accept-encoding'];
  if (typeof acceptEncoding !== 'string' || !acceptEncoding.includes('gzip')) {
    next();
    return;
  }

  const originalJson = res.json.bind(res);
  res.json = ((body: unknown): Response => {
    if (res.headersSent) {
      return originalJson(body);
    }

    const serialized = JSON.stringify(body);
    if (Buffer.byteLength(serialized, 'utf8') < MIN_COMPRESS_BYTES) {
      return originalJson(body);
    }

    const compressed = zlib.gzipSync(serialized);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Content-Length', String(compressed.length));
    return res.send(compressed);
  }) as Response['json'];

  next();
};
