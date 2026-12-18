import type { Pence } from './money';

/**
 * QR payment payload.
 *
 * Format:  CW1|<type>|<payeeId>|<amountPence or empty>|<reference>|<expiry epoch s>|<crc>
 *   type: M = merchant (pay at till), P = person (request money)
 *
 * The CRC-16/CCITT checksum (the same one EMVCo merchant QR codes use) catches
 * damaged or hand-edited codes. It is NOT a security control: the server always
 * re-fetches the payee and amount from its own records before money moves.
 */
export interface QrPayload {
  type: 'merchant' | 'person';
  payeeId: string;
  amountPence: Pence | null;
  reference: string;
  expiresAt: number; // epoch seconds
}

export function crc16(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

const SAFE = /^[A-Za-z0-9_-]{1,64}$/;

export function encodeQr(p: QrPayload): string {
  if (!SAFE.test(p.payeeId) || !/^[A-Za-z0-9 _-]{0,18}$/.test(p.reference)) {
    throw new Error('Invalid QR fields');
  }
  const body = [
    'CW1',
    p.type === 'merchant' ? 'M' : 'P',
    p.payeeId,
    p.amountPence ?? '',
    p.reference,
    p.expiresAt,
  ].join('|');
  return `${body}|${crc16(body)}`;
}

export type QrDecodeResult =
  | { ok: true; payload: QrPayload }
  | { ok: false; reason: 'not_crystal' | 'damaged' | 'expired' | 'invalid' };

export function decodeQr(raw: string, nowSeconds = Math.floor(Date.now() / 1000)): QrDecodeResult {
  const parts = raw.trim().split('|');
  if (parts[0] !== 'CW1' || parts.length !== 7) return { ok: false, reason: 'not_crystal' };
  const [, type, payeeId = '', amount = '', reference = '', expiry = '', crc] = parts;
  if (crc16(parts.slice(0, 6).join('|')) !== crc) return { ok: false, reason: 'damaged' };
  if ((type !== 'M' && type !== 'P') || !SAFE.test(payeeId))
    return { ok: false, reason: 'invalid' };
  const amountPence = amount === '' ? null : Number(amount);
  if (amountPence !== null && (!Number.isSafeInteger(amountPence) || amountPence <= 0)) {
    return { ok: false, reason: 'invalid' };
  }
  const expiresAt = Number(expiry);
  if (!Number.isFinite(expiresAt)) return { ok: false, reason: 'invalid' };
  if (expiresAt < nowSeconds) return { ok: false, reason: 'expired' };
  return {
    ok: true,
    payload: {
      type: type === 'M' ? 'merchant' : 'person',
      payeeId,
      amountPence,
      reference,
      expiresAt,
    },
  };
}
