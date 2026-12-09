import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';
import type { Env } from '../../config/env';

interface MailInput {
  to: string;
  subject: string;
  html: string;
}

@Injectable()
export class MailService implements OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  constructor(private readonly config: ConfigService<Env>) {}

  private getTransporter(): Transporter {
    if (!this.transporter) {
      const port = this.config.getOrThrow<number>('SMTP_PORT');
      const secure = this.config.get<boolean | undefined>('SMTP_SECURE') ?? port === 465;
      const smtpUser = this.config.get<string>('SMTP_USER');
      this.transporter = nodemailer.createTransport({
        pool: true,
        host: this.config.getOrThrow<string>('SMTP_HOST'),
        port,
        secure,
        connectionTimeout: 10_000,
        socketTimeout: 15_000,
        auth: smtpUser
          ? { user: smtpUser, pass: this.config.getOrThrow<string>('SMTP_PASS') }
          : undefined,
      });
    }
    return this.transporter;
  }

  onModuleDestroy(): void {
    this.transporter?.close();
    this.transporter = null;
  }

  async send(input: MailInput): Promise<void> {
    if (!this.config.getOrThrow('MAIL_ENABLED')) {
      this.logger.log(`Mail disabled: ${input.subject} to ${input.to}`);
      return;
    }
    const from = this.config.getOrThrow<string>('MAIL_FROM').trim();
    if (this.config.getOrThrow('MAIL_PROVIDER') === 'smtp') {
      await this.getTransporter().sendMail({ from, ...input });
      return;
    }
    const parsed = /^(.*)<([^>]+)>$/.exec(from);
    const sender = {
      name: parsed?.[1].trim() || 'SanGo',
      email: (parsed?.[2] ?? from).trim(),
    };
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'api-key': this.config.getOrThrow('BREVO_API_KEY'),
      },
      body: JSON.stringify({
        sender,
        to: [{ email: input.to }],
        subject: input.subject,
        htmlContent: input.html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Brevo returned ${response.status}`);
  }
}
