import 'reflect-metadata';
import { validateEnv } from './env.validation.js';

const DATABASE_URL = 'postgresql://user:secret@localhost:5432/sikapay';

describe('validateEnv', () => {
  it('applies defaults', () => {
    const env = validateEnv({ DATABASE_URL });

    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
  });

  it('converts PORT to a number', () => {
    expect(validateEnv({ DATABASE_URL, PORT: '4000' }).PORT).toBe(4000);
  });

  it('rejects an invalid PORT', () => {
    expect(() => validateEnv({ DATABASE_URL, PORT: 'abc' })).toThrow('PORT');
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => validateEnv({})).toThrow('DATABASE_URL');
  });

  it('does not reveal a rejected DATABASE_URL', () => {
    expect(() =>
      validateEnv({ DATABASE_URL: 'mysql://user:secret@localhost/db' }),
    ).toThrow(/^(?!.*secret).*$/);
  });
});
