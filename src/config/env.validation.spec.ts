import 'reflect-metadata';
import { validateEnv } from './env.validation.js';

const valid = {
  DATABASE_URL: 'postgresql://user:secret@localhost:5432/sikapay',
  JWT_SECRET: 'test-only-value-of-at-least-32-characters',
  BREVO_API_KEY: 'test-only-key',
  BREVO_SENDER_EMAIL: 'sender@example.com',
  BREVO_SENDER_NAME: 'Sikapay',
  WEBHOOKS_ENCRYPTION_KEY: 'test-only-key-of-at-least-32-characters',
};

describe('validateEnv', () => {
  it('applies defaults', () => {
    const env = validateEnv(valid);

    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.MOCK_PROVIDER_ENABLED).toBe('false');
  });

  it('converts PORT to a number', () => {
    expect(validateEnv({ ...valid, PORT: '4000' }).PORT).toBe(4000);
  });

  it('rejects an invalid PORT', () => {
    expect(() => validateEnv({ ...valid, PORT: 'abc' })).toThrow('PORT');
  });

  it.each([
    'DATABASE_URL',
    'JWT_SECRET',
    'BREVO_API_KEY',
    'BREVO_SENDER_EMAIL',
    'BREVO_SENDER_NAME',
    'WEBHOOKS_ENCRYPTION_KEY',
  ])('rejects a missing %s', (name) => {
    expect(() => validateEnv({ ...valid, [name]: undefined })).toThrow(name);
  });

  it('rejects a short JWT_SECRET', () => {
    expect(() => validateEnv({ ...valid, JWT_SECRET: 'short' })).toThrow(
      'JWT_SECRET',
    );
  });

  it('does not reveal a rejected DATABASE_URL', () => {
    expect(() =>
      validateEnv({
        ...valid,
        DATABASE_URL: 'mysql://user:secret@localhost/db',
      }),
    ).toThrow(/^(?!.*secret).*$/);
  });
});
