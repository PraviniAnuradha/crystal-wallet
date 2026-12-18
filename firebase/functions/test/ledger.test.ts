import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { MockKycProvider } from '../src/kyc/provider';
import { verifySignature } from '../src/lib/signature';
import { buildPaymentTransaction, cashbackRate, categorise } from '../src/services/ledger';

const lowRisk = { score: 0.02, level: 'low' as const, reasons: [], modelVersion: 't' };

describe('ledger', () => {
  it('builds an immutable-shaped payment with ML category and cashback', () => {
    const tx = buildPaymentTransaction({
      uid: 'u1',
      id: 't1',
      amountPence: 480,
      merchantName: 'Bramble Coffee',
      description: 'QR PAYMENT',
      method: 'qr_payment',
      reference: 'QR-1',
      createdAt: '2026-12-18T10:00:00.000Z',
      offers: [],
      risk: lowRisk,
    });
    expect(tx.amountPence).toBe(-480);
    expect(tx.category).toBe('eating_out');
    expect(tx.categorySource).toBe('model');
    expect(tx.cashbackPence).toBe(5); // 1% of £4.80, rounded
  });

  it('prefers the merchant category code over the model', () => {
    expect(categorise('Anything', '', 'health')).toEqual({
      category: 'health',
      categorySource: 'merchant_code',
    });
  });

  it('applies the best active offer', () => {
    const offers = [
      {
        id: 'o',
        merchantName: 'Meadow Superstore',
        ratePercent: 2,
        detail: '',
        endsAt: '2099-01-01',
        active: true,
      },
    ];
    expect(cashbackRate('meadow superstore', 'contactless', offers)).toBe(2);
    expect(cashbackRate('Other', 'contactless', offers)).toBe(0);
  });

  it('rejects invalid amounts', () => {
    expect(() =>
      buildPaymentTransaction({
        uid: 'u',
        id: 't',
        amountPence: 1.5,
        merchantName: 'x',
        description: '',
        method: 'qr_payment',
        reference: 'r',
        createdAt: '',
        offers: [],
        risk: lowRisk,
      }),
    ).toThrow();
  });
});

describe('card webhook signature', () => {
  const secret = 'whsec_test';
  const body = '{"eventId":"e1"}';
  const sign = (t: number, b = body) =>
    `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${b}`).digest('hex')}`;

  it('accepts a fresh, correct signature', () => {
    expect(verifySignature(body, sign(1000), secret, 1010)).toBe(true);
  });

  it('rejects tampered bodies, old timestamps and missing headers', () => {
    expect(verifySignature('{"eventId":"e2"}', sign(1000), secret, 1010)).toBe(false);
    expect(verifySignature(body, sign(1000), secret, 2000)).toBe(false);
    expect(verifySignature(body, undefined, secret, 1000)).toBe(false);
  });
});

describe('mock KYC provider', () => {
  const base = {
    legalFirstName: 'Sam',
    dateOfBirth: '1995-04-02',
    documentType: 'passport' as const,
    address: { line1: '1 Union Street', town: 'Aberdeen', postcode: 'AB11 6BA' },
    documentPath: 'kyc/u/document-1.jpg',
    selfiePath: 'kyc/u/selfie-1.jpg',
  };
  it.each([
    ['Taylor', 'approved'],
    ['Review-Me', 'manual_review'],
    ['Reject-Me', 'rejected'],
  ])('last name %s → %s', async (legalLastName, decision) => {
    const result = await new MockKycProvider().verify('u1', { ...base, legalLastName });
    expect(result.decision).toBe(decision);
  });
});
