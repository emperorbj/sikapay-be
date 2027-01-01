import { createHash } from 'node:crypto';

export const SECRET_KEY_PREFIX = 'sk_test';

export const hashSecretKey = (secretKey: string): string =>
  createHash('sha256').update(secretKey).digest('hex');
