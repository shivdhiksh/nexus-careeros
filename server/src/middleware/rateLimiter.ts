import rateLimit from 'express-rate-limit';
import type { Request } from 'express';

function keyByUserOrIp(req: Request): string {
  const uid = req.authUser?.uid;
  return uid ? `uid:${uid}` : `ip:${req.ip ?? 'unknown'}`;
}

export const generalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 180,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: keyByUserOrIp,
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many requests. Please slow down and try again shortly.',
  },
});

export const aiEndpointLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: keyByUserOrIp,
  message: {
    error: 'AI_RATE_LIMIT_EXCEEDED',
    message: 'AI generation quota reached for this window. Please wait a few minutes.',
  },
});
