import nodemailer from 'nodemailer';
import { MailService } from './mail.service';
jest.mock('nodemailer', () => ({ __esModule: true, default: { createTransport: jest.fn() } }));

describe('MailService', () => {
  const values: Record<string, unknown> = {
    MAIL_ENABLED: false,
    MAIL_PROVIDER: 'smtp',
    MAIL_FROM: '  SanGo <noreply@sango.vn>  ',
    SMTP_HOST: 'localhost',
    SMTP_PORT: 1025,
    SMTP_SECURE: undefined,
    SMTP_USER: '',
    SMTP_PASS: '',
    BREVO_API_KEY: 'key',
  };
  const config = { getOrThrow: (key: string) => values[key], get: (key: string) => values[key] };
  const input = { to: 'user@sango.vn', subject: 'Thông báo', html: '<p>Xin chào</p>' };

  beforeEach(() => {
    values.MAIL_ENABLED = false;
    values.MAIL_PROVIDER = 'smtp';
    values.SMTP_PORT = 1025;
    values.SMTP_SECURE = undefined;
    jest.clearAllMocks();
  });

  it('does not contact a provider when mail is disabled', async () => {
    const service = new MailService(config as never);
    await service.send(input);
    expect(nodemailer.createTransport).not.toHaveBeenCalled();
  });

  it('reuses a single pooled SMTP transporter with timeouts and closes it on destroy', async () => {
    values.MAIL_ENABLED = true;
    const sendMail = jest.fn().mockResolvedValue(undefined);
    const close = jest.fn();
    jest.mocked(nodemailer.createTransport).mockReturnValue({ sendMail, close } as never);
    const service = new MailService(config as never);

    await service.send(input);
    await service.send(input);

    expect(nodemailer.createTransport).toHaveBeenCalledTimes(1);
    expect(nodemailer.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        pool: true,
        secure: false,
        connectionTimeout: 10_000,
        socketTimeout: 15_000,
      }),
    );
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(sendMail).toHaveBeenCalledWith({ from: 'SanGo <noreply@sango.vn>', ...input });

    service.onModuleDestroy();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('defaults SMTP secure to true when port is 465', async () => {
    values.MAIL_ENABLED = true;
    values.SMTP_PORT = 465;
    const sendMail = jest.fn().mockResolvedValue(undefined);
    jest
      .mocked(nodemailer.createTransport)
      .mockReturnValue({ sendMail, close: jest.fn() } as never);
    const service = new MailService(config as never);

    await service.send(input);
    expect(nodemailer.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ secure: true }),
    );
  });

  it('sends through Brevo HTTP API with trimmed MAIL_FROM and AbortSignal timeout', async () => {
    values.MAIL_ENABLED = true;
    values.MAIL_PROVIDER = 'brevo';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);
    const service = new MailService(config as never);

    await service.send(input);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.brevo.com/v3/smtp/email',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    const rawBody = fetchMock.mock.calls[0]?.[1]?.body;
    const body = JSON.parse(typeof rawBody === 'string' ? rawBody : '{}') as {
      sender: { name: string; email: string };
    };
    expect(body.sender).toEqual({ name: 'SanGo', email: 'noreply@sango.vn' });
    fetchMock.mockRestore();
  });
});
