export const WEBHOOK_EVENTS = [
  'charge.success',
  'charge.failed',
  'refund.processed',
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];
