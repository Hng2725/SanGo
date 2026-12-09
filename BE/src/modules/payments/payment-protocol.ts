import { createHmac, timingSafeEqual } from 'node:crypto';

// Bank names already stored by SanGo and aliases received from SePay.
// BINs verified against https://api.vietqr.io/v3/banks.
const bankBins = new Map<string, string>([
  ['vietinbank', '970415'],
  ['icb', '970415'],
  ['vietcombank', '970436'],
  ['vcb', '970436'],
  ['bidv', '970418'],
  ['agribank', '970405'],
  ['vba', '970405'],
  ['ocb', '970448'],
  ['mbbank', '970422'],
  ['mb', '970422'],
  ['techcombank', '970407'],
  ['tcb', '970407'],
  ['acb', '970416'],
  ['vpbank', '970432'],
  ['vpb', '970432'],
  ['tpbank', '970423'],
  ['tpb', '970423'],
  ['sacombank', '970403'],
  ['stb', '970403'],
  ['hdbank', '970437'],
  ['bvbank', '970454'],
  ['vccb', '970454'],
  ['scb', '970429'],
  ['vib', '970441'],
  ['shb', '970443'],
  ['eximbank', '970431'],
  ['msb', '970426'],
  ['maritimebank', '970426'],
  ['cake', '546034'],
  ['ubank', '546035'],
  ['timo', '963388'],
  ['saigonbank', '970400'],
  ['bacabank', '970409'],
  ['pvcombank', '970412'],
  ['pvcombankpay', '971133'],
  ['mbv', '970414'],
  ['ncb', '970419'],
  ['shinhanbank', '970424'],
  ['shinhan', '970424'],
  ['abbank', '970425'],
  ['vietabank', '970427'],
  ['namabank', '970428'],
  ['pgbank', '970430'],
  ['vietbank', '970433'],
  ['baovietbank', '970438'],
  ['seabank', '970440'],
  ['coopbank', '970446'],
  ['lpbank', '970449'],
  ['kienlongbank', '970452'],
  ['klb', '970452'],
  ['kbank', '668888'],
  ['vcbneo', '970444'],
  ['cimb', '422589'],
  ['indovinabank', '970434'],
  ['wooribank', '970457'],
  ['woori', '970457'],
  ['kookminhanoi', '970462'],
  ['kookmintphcm', '970463'],
]);

export function vietQrBankBin(name: string): string | undefined {
  return bankBins.get(
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[^a-z0-9]/g, ''),
  );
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
  const codes = [...new Set(content.toUpperCase().match(/\bSG[0-9A-F]{16}\b/g))];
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
