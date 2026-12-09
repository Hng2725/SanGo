import { createHmac } from 'node:crypto';
import {
  buildVietQr,
  hasValidSePaySignature,
  paymentReferenceIn,
  vietQrBankBin,
} from './payment-protocol';

describe('VietQR and SePay', () => {
  it('resolves Vietnamese bank BINs via @sango/shared', () => {
    expect(vietQrBankBin('VietinBank')).toBe('970415');
    expect(vietQrBankBin('MBBank')).toBe('970422');
    expect(vietQrBankBin('VCB')).toBe('970436');
    expect(vietQrBankBin('UnknownBank')).toBeUndefined();
  });

  it('encodes the MB account, amount and fixed-width order reference in the VietQR payload', () => {
    expect(buildVietQr('970422', '0123456789', 300_000, 'SGA1B2C3D4E5F60718')).toMatch(
      /^00020101021238540010A00000072701240006970422011001234567890208QRIBFTTA530370454063000005802VN62220818SGA1B2C3D4E5F607186304[0-9A-F]{4}$/,
    );
  });

  it('authenticates the untouched body and rejects tampering and stale signatures', () => {
    const now = new Date('2026-12-09T10:30:00.000Z');
    const timestamp = String(now.getTime() / 1000);
    const body = Buffer.from('{ "id": 1 }');
    const secret = 'sepay-fixture-signing-secret';
    const signature = `sha256=${createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest('hex')}`;
    expect(hasValidSePaySignature(secret, timestamp, signature, body, now)).toBe(true);
    expect(hasValidSePaySignature(secret, timestamp, signature, Buffer.from('{"id":1}'), now)).toBe(
      false,
    );
    expect(
      hasValidSePaySignature(secret, timestamp, signature, body, new Date(+now + 301_000)),
    ).toBe(false);
  });

  it('extracts exactly one complete payment reference including SEVQR prefix and underscores', () => {
    expect(paymentReferenceIn('MBVCB SGa1b2c3d4e5f60718 CK')).toBe('SGA1B2C3D4E5F60718');
    expect(paymentReferenceIn('SEVQRSGA1B2C3D4E5F60718')).toBe('SGA1B2C3D4E5F60718');
    expect(paymentReferenceIn('SEVQR SGA1B2C3D4E5F60718')).toBe('SGA1B2C3D4E5F60718');
    expect(paymentReferenceIn('FT24344_SGA1B2C3D4E5F60718_1')).toBe('SGA1B2C3D4E5F60718');
    expect(paymentReferenceIn('XSGA1B2C3D4E5F60718')).toBeUndefined();
    expect(paymentReferenceIn('SGA1B2C3D4E5F60718 SG1111222233334444')).toBeUndefined();
  });
});
