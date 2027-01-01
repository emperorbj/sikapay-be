export const trim = (value: unknown): unknown =>
  typeof value === 'string' ? value.trim() : value;
