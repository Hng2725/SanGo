import { createHmac, timingSafeEqual } from 'node:crypto';
import { findVietnameseBankBin } from '@sango/shared';

export function vietQrBankBin(name: string): string | undefined {
  return findVietnameseBankBin(name);
}

function tlv(tag: string, value: string): string {
  return tag + String(value.length).padStart(2, '0') + value;
}

export function buildVietQr(bin: string, account: string, amount: number, code: string): string {
  const recipient = tlv('00', bin) + tlv('01', account);
  const network = tlv('00', 'A000000727') + tlv('01', recipient) + tlv('02', 'QRIBFTTA');
  const payload =
    '000201010212' +
    tlv('38', network) +
    '5303704' +
    tlv('54', String(amount)) +
    '5802VN' +
    tlv('62', tlv('08', code)) +
    '6304';

  // CRC-16/CCITT-FALSE, calculated over the payload including the CRC tag and length.
  let crc = 0xffff;
  for (const byte of Buffer.from(payload, 'ascii')) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
    }
  }
  return payload + crc.toString(16).toUpperCase().padStart(4, '0');
}

export function paymentReferenceIn(content: string): string | undefined {
  const matches = Array.from(
    content.toUpperCase().matchAll(/(?<![A-Z0-9])(?:SEVQR)?(SG[0-9A-F]{16})(?![A-Z0-9])/g),
    (match) => match[1],
  );
  const codes = [...new Set(matches)];
  return codes.length === 1 ? codes[0] : undefined;
}

export function hasValidSePaySignature(
  secret: string,
  timestamp: string | undefined,
  signature: string | undefined,
  body: Buffer | undefined,
  now: Date,
): boolean {
  if (!timestamp || !/^\d{10,11}$/.test(timestamp) || !body) return false;
  const supplied = signature?.match(/^sha256=([a-f0-9]{64})$/i)?.[1];
  if (!supplied || Math.abs(+now - Number(timestamp) * 1_000) > 300_000) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(supplied, 'hex'));
}
