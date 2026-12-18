import { createHmac, timingSafeEqual } from 'node:crypto';

/** Signature header: `t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">` (Stripe-style). */
export function verifySignature(rawBody: string, header: string | undefined, secret: string, nowSeconds: number): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(nowSeconds - t) > 300) return false; // replay window: 5 minutes
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  const given = parts.v1 ?? '';
  return given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}
