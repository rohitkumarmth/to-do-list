import type { NextFunction, Response } from 'express';
import type { AuthRequest } from '../../middleware/auth.ts';

interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<number, RateBucket>();

export function createAiRateLimiter(maxRequests = 25, windowMs = 60_000) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const userId = req.dbUser?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const now = Date.now();
    const bucket = buckets.get(userId) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < windowMs);

    if (bucket.timestamps.length >= maxRequests) {
      const oldest = bucket.timestamps[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: `AI rate limit reached (${maxRequests} requests/minute). Please retry in ${retryAfterSeconds}s.`,
      });
      return;
    }

    bucket.timestamps.push(now);
    buckets.set(userId, bucket);
    next();
  };
}
