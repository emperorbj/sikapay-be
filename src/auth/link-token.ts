import { createHash, randomBytes } from 'node:crypto';

// One-time tokens for emailed links. Only the hash is stored.
export const createLinkToken = (): string =>
  randomBytes(32).toString('base64url');

export const hashLinkToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
