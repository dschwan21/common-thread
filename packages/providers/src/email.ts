export interface SentEmailRecord {
  to: string;
  subject: string;
  text: string;
  html?: string;
  kind: "magic_link" | "notification";
  metadata?: Record<string, unknown>;
  sentAt: string;
}

export interface EmailProvider {
  readonly name?: string;
  sendMagicLink(input: {
    email: string;
    url: string;
    token: string;
  }): Promise<void>;
  sendNotification?(input: {
    to: string;
    subject: string;
    text: string;
    html?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
}

/**
 * Local dev in-memory & optional console EmailProvider for testing and offline runs.
 */
export class MemoryEmailProvider implements EmailProvider {
  readonly name = "memory-email";
  readonly outbox: SentEmailRecord[] = [];
  private readonly logToConsole: boolean;

  constructor(options: { logToConsole?: boolean } = {}) {
    this.logToConsole = options.logToConsole ?? false;
  }

  async sendMagicLink(input: {
    email: string;
    url: string;
    token: string;
  }): Promise<void> {
    const record: SentEmailRecord = {
      to: input.email,
      subject: "Sign in to Common Thread",
      text: `Sign in using your magic link: ${input.url}`,
      kind: "magic_link",
      metadata: { token: input.token, url: input.url },
      sentAt: new Date().toISOString(),
    };
    this.outbox.push(record);
    if (this.logToConsole) {
      console.info(`[email:dev] Magic link for ${input.email}: ${input.url}`);
    }
  }

  async sendNotification(input: {
    to: string;
    subject: string;
    text: string;
    html?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const record: SentEmailRecord = {
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
      kind: "notification",
      metadata: input.metadata,
      sentAt: new Date().toISOString(),
    };
    this.outbox.push(record);
    if (this.logToConsole) {
      console.info(`[email:dev] Notification to ${input.to}: ${input.subject}`);
    }
  }

  clear(): void {
    this.outbox.length = 0;
  }
}

export interface HttpEmailConfig {
  provider: "resend" | "smtp-webhook";
  apiKey: string;
  from: string;
  endpoint?: string;
  fetchFn?: typeof fetch;
}

/**
 * Resend / SMTP-webhook HTTP EmailProvider adapter for production delivery.
 */
export class HttpEmailProvider implements EmailProvider {
  readonly name: string;
  private readonly config: HttpEmailConfig;
  private readonly fetchFn: typeof fetch;

  constructor(config: HttpEmailConfig) {
    this.config = config;
    this.name = `http-email-${config.provider}`;
    this.fetchFn = config.fetchFn ?? fetch;
  }

  private async postEmail(payload: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<void> {
    const endpoint =
      this.config.endpoint ?? "https://api.resend.com/emails";
    const res = await this.fetchFn(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        from: this.config.from,
        to: [payload.to],
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      }),
    });
    if (!res.ok) {
      throw new Error(
        `HttpEmailProvider (${this.config.provider}) failed with status ${res.status}`
      );
    }
  }

  async sendMagicLink(input: {
    email: string;
    url: string;
    token: string;
  }): Promise<void> {
    await this.postEmail({
      to: input.email,
      subject: "Sign in to Common Thread",
      text: `Click to sign in to Common Thread: ${input.url}`,
      html: `<p>Click to sign in to Common Thread: <a href="${input.url}">${input.url}</a></p>`,
    });
  }

  async sendNotification(input: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<void> {
    await this.postEmail(input);
  }
}

export function createEmailProvider(
  env: Record<string, string | undefined> = process.env
): EmailProvider {
  if (env.RESEND_API_KEY) {
    return new HttpEmailProvider({
      provider: "resend",
      apiKey: env.RESEND_API_KEY,
      from: env.EMAIL_FROM ?? "Common Thread <noreply@commonthread.local>",
    });
  }
  if (env.SMTP_WEBHOOK_URL && env.SMTP_WEBHOOK_KEY) {
    return new HttpEmailProvider({
      provider: "smtp-webhook",
      apiKey: env.SMTP_WEBHOOK_KEY,
      endpoint: env.SMTP_WEBHOOK_URL,
      from: env.EMAIL_FROM ?? "Common Thread <noreply@commonthread.local>",
    });
  }
  return new MemoryEmailProvider();
}
