import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { BankHubClient } from './bank-hub.client';

describe('Bank Hub provider client', () => {
  const config = new ConfigService<Partial<Env>>({
    SEPAY_BANK_HUB_MODE: 'sandbox',
    SEPAY_BANK_HUB_CLIENT_ID: 'test-client',
    SEPAY_BANK_HUB_CLIENT_SECRET: 'test-secret',
  });
  const callback = 'http://localhost:5173/owner/revenue?bankhub=return';
  const companyXid = 'company-1';
  const url = 'https://bankhub-sandbox.sepay.vn/link/test';

  afterEach(() => jest.restoreAllMocks());

  it('authenticates server-side and only returns a SePay hosted link', async () => {
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ access_token: 'provider-token', ttl: 60 }))
      .mockResolvedValueOnce(Response.json({ hosted_link_url: url, link_token: 'private' }));
    const client = new BankHubClient(config);
    await expect(client.createLink('sandbox', companyXid, callback)).resolves.toEqual({ url });
    expect(fetch).toHaveBeenNthCalledWith(
      1,
      'https://bankhub-api-sandbox.sepay.vn/v1/token',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + Buffer.from('test-client:test-secret').toString('base64'),
        },
      }),
    );
    const [endpoint, options] = fetch.mock.calls[1];
    expect(endpoint).toBe('https://bankhub-api-sandbox.sepay.vn/v1/link-token/create');
    expect(options?.headers).toEqual({
      Authorization: 'Bearer provider-token',
      'Content-Type': 'application/json',
    });
    expect(options?.body).toContain(callback);
  });

  it('rejects an unexpected link origin', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ access_token: 'provider-token', ttl: 60 }))
      .mockResolvedValueOnce(
        Response.json({ hosted_link_url: 'https://bankhub.sepay.vn.example.org/link/test' }),
      );
    await expect(
      new BankHubClient(config).createLink('sandbox', companyXid, callback),
    ).rejects.toThrow();
  });
});
