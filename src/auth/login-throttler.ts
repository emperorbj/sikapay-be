import { Reflector } from '@nestjs/core';
import { minutes, normalizeIp, type ThrottlerOptions } from '@nestjs/throttler';
import { normalizeEmail } from './normalize-email.js';

export const LimitLoginAttempts = Reflector.createDecorator<true>();

const reflector = new Reflector();

// Counts per email and IP address, only on routes marked @LimitLoginAttempts(true).
export const loginThrottler: ThrottlerOptions = {
  name: 'login',
  ttl: minutes(15),
  limit: 5,
  skipIf: (context) => !reflector.get(LimitLoginAttempts, context.getHandler()),
  getTracker: (req) =>
    `${String(normalizeEmail(req.body?.email))}|${normalizeIp(req.ip)}`,
};
