import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BankHubMode } from '@sango/shared';
import { z } from 'zod';
import { AppException } from '../../common/exceptions/app.exception';
import type { Env } from '../../config/env';

const origins = {
  sandbox: 'https://bankhub-api-sandbox.sepay.vn',
  production: 'https://bankhub-api.sepay.vn',
};
const xid = z.string().min(1).max(128);
const tokenSchema = z.object({ access_token: z.string().min(1), ttl: z.number().positive() });
const companySchema = z.object({ xid, full_name: z.string() });
const pageSchema = z.object({
  data: z.array(z.unknown()),
  meta: z.object({ has_more: z.boolean() }),
});
const active = z
  .union([z.boolean(), z.number(), z.string()])
  .transform((value) => value === true || value === 1 || value === '1' || value === 'true');
const accountSchema = z.object({
  xid,
  company_xid: xid,
  account_number: z.string(),
  bank_bin: z.string(),
  active,
  bank_api_connected: active,
});

function providerError() {
  return new AppException(
    HttpStatus.SERVICE_UNAVAILABLE,
    'INTERNAL_ERROR',
    'SePay Bank Hub tạm thời không phản hồi. Vui lòng thử lại.',
  );
}

@Injectable()
export class BankHubClient {
  private token?: { mode: BankHubMode; value: string; expiresAt: number };
  private pendingToken?: { mode: BankHubMode; promise: Promise<string> };

  constructor(private readonly config: ConfigService<Env>) {}

  async findOrCreateCompany(mode: BankHubMode, name: string) {
    const companies = await this.list(mode, '/company', { q: name }, companySchema);
    const existing = companies.find((company) => company.full_name === name);
    if (existing) return existing.xid;
    const result = await this.request(mode, '/company/create', z.object({ data: companySchema }), {
      full_name: name,
      status: 'Active',
    });
    return result.data.xid;
  }

  listAccounts(mode: BankHubMode, companyXid: string) {
    return this.list(mode, '/bank-account', { company_xid: companyXid }, accountSchema);
  }

  async createLink(mode: BankHubMode, companyXid: string, callback: string, accountXid?: string) {
    const { hosted_link_url } = await this.request(
      mode,
      '/link-token/create',
      z.object({ hosted_link_url: z.string().url() }),
      {
        company_xid: companyXid,
        purpose: accountXid ? 'UNLINK_BANK_ACCOUNT' : 'LINK_BANK_ACCOUNT',
        bank_account_xid: accountXid,
        completion_redirect_uri: callback,
        is_mobile_app: 0,
        language: 'vi',
      },
    );
    const link = new URL(hosted_link_url);
    const trustedOrigin =
      link.origin === 'https://bankhub.sepay.vn' ||
      (mode === 'sandbox' && link.origin === 'https://bankhub-sandbox.sepay.vn');
    if (!trustedOrigin || link.username || link.password || !link.pathname.startsWith('/link/')) {
      throw providerError();
    }
    return { url: link.href };
  }

  private async list<T>(
    mode: BankHubMode,
    path: string,
    filters: Record<string, string>,
    item: z.ZodType<T, z.ZodTypeDef, unknown>,
  ): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1; page <= 10; page++) {
      const query = new URLSearchParams({ ...filters, page: String(page), per_page: '20' });
      const result = await this.request(mode, path + '?' + query.toString(), pageSchema);
      const parsed = item.array().safeParse(result.data);
      if (!parsed.success) throw providerError();
      items.push(...parsed.data);
      if (!result.meta.has_more) return items;
    }
    throw providerError();
  }

  private async request<T>(
    mode: BankHubMode,
    path: string,
    schema: z.ZodType<T>,
    body?: Record<string, unknown>,
  ): Promise<T> {
    const send = (token: string) =>
      this.fetch(mode, path, {
        method: body ? 'POST' : 'GET',
        headers: {
          Authorization: 'Bearer ' + token,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body && JSON.stringify(body),
      });
    const token = await this.accessToken(mode);
    let response = await send(token);
    if (response.status === 401) {
      if (this.token?.value === token) this.token = undefined;
      response = await send(await this.accessToken(mode));
    }
    return this.parse(response, schema);
  }

  private accessToken(mode: BankHubMode): Promise<string> {
    if (this.token?.mode === mode && this.token.expiresAt > Date.now()) {
      return Promise.resolve(this.token.value);
    }
    if (this.pendingToken?.mode === mode) {
      return this.pendingToken.promise;
    }
    const promise = this.fetchAccessToken(mode).finally(() => {
      if (this.pendingToken?.promise === promise) {
        this.pendingToken = undefined;
      }
    });
    this.pendingToken = { mode, promise };
    return promise;
  }

  private async fetchAccessToken(mode: BankHubMode): Promise<string> {
    const id = this.config.getOrThrow<string>('SEPAY_BANK_HUB_CLIENT_ID');
    const secret = this.config.getOrThrow<string>('SEPAY_BANK_HUB_CLIENT_SECRET');
    const credentials = Buffer.from(id + ':' + secret).toString('base64');
    const response = await this.fetch(mode, '/token', {
      method: 'POST',
      headers: { Authorization: 'Basic ' + credentials },
    });
    const result = await this.parse(response, tokenSchema);
    this.token = {
      mode,
      value: result.access_token,
      expiresAt: Date.now() + Math.max(0, result.ttl - 5) * 1000,
    };
    return this.token.value;
  }

  private async fetch(mode: BankHubMode, path: string, init: RequestInit) {
    try {
      return await fetch(origins[mode] + '/v1' + path, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw providerError();
    }
  }

  private async parse<T>(response: Response, schema: z.ZodType<T>) {
    if (!response.ok) throw providerError();
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw providerError();
    return parsed.data;
  }
}
