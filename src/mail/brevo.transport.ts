import {
  MailProviderError,
  MailTransport,
  type MailMessage,
  type MailTransportResult,
  type MailTransportSendOptions,
} from '@nestjs/mail';

// Supports what we send today: HTML and text, without attachments, cc or bcc.
export class BrevoTransport extends MailTransport {
  readonly #apiKey: string;

  constructor(apiKey: string) {
    super();
    this.#apiKey = apiKey;
  }

  async send(
    message: MailMessage,
    { signal }: MailTransportSendOptions,
  ): Promise<MailTransportResult> {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': this.#apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: message.from.name, email: message.from.address },
        to: message.to.map(({ name, address }) => ({ name, email: address })),
        subject: message.subject,
        htmlContent: message.html,
        textContent: message.text,
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    });

    if (!response.ok) {
      throw new MailProviderError({
        provider: 'brevo',
        status: response.status,
        detail: await response.text(),
      });
    }

    const { messageId } = (await response.json()) as { messageId?: string };
    return { providerMessageId: messageId };
  }
}
