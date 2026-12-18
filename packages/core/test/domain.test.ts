import { describe, expect, it } from 'vitest';
import {
  ageOn,
  budgetStatus,
  buildDemoDataset,
  checkPasscodeStrength,
  decodeQr,
  encodeQr,
  forecastMonth,
  formatGBP,
  formatSignedGBP,
  kycSubmissionSchema,
  monthlySpend,
  normalisePostcode,
  parseGBP,
  passwordProblem,
  predictCategory,
  recordAttempt,
  scoreRisk,
  extractFeatures,
  toSpendLines,
  tokenize,
  UK_POSTCODE,
  type CategoriserModel,
} from '../src';

describe('money', () => {
  it('formats UK currency with a true minus sign', () => {
    expect(formatGBP(248640)).toBe('£2,486.40');
    expect(formatGBP(-480)).toBe('−£4.80');
    expect(formatSignedGBP(4000)).toBe('+£40.00');
  });

  it('parses user input strictly', () => {
    expect(parseGBP('£1,234.5')).toBe(123450);
    expect(parseGBP('4.80')).toBe(480);
    expect(parseGBP('1.234')).toBeNull();
    expect(parseGBP('abc')).toBeNull();
  });
});

describe('KYC', () => {
  it('validates UK postcodes', () => {
    for (const ok of ['AB10 1AB', 'ab101ab', 'SW1A 1AA', 'M1 1AE', 'GIR 0AA'])
      expect(UK_POSTCODE.test(ok)).toBe(true);
    for (const bad of ['12345', 'AB10', 'QQ1 1AA']) expect(UK_POSTCODE.test(bad)).toBe(false);
    expect(normalisePostcode('ab101ab')).toBe('AB10 1AB');
  });

  it('requires applicants to be 18 or over', () => {
    const today = new Date('2026-12-18T00:00:00Z');
    expect(ageOn('2008-12-18', today)).toBe(18);
    expect(ageOn('2008-12-19', today)).toBe(17);
    const result = kycSubmissionSchema(today).safeParse({
      legalFirstName: 'Sam',
      legalLastName: "O'Neill",
      dateOfBirth: '2010-01-01',
      address: { line1: '1 Union Street', town: 'Aberdeen', postcode: 'AB11 6BA' },
      documentType: 'passport',
      documentPath: 'kyc/u1/document-front.jpg',
      selfiePath: 'kyc/u1/selfie-1.jpg',
    });
    expect(result.success).toBe(false);
  });
});

describe('QR payments', () => {
  const payload = {
    type: 'merchant' as const,
    payeeId: 'm_bramble',
    amountPence: 480,
    reference: 'TILL 2',
    expiresAt: 2_000_000_000,
  };

  it('round-trips a payload', () => {
    expect(decodeQr(encodeQr(payload), 1_900_000_000)).toEqual({ ok: true, payload });
  });

  it('detects tampering and expiry', () => {
    const code = encodeQr(payload).replace('|480|', '|48000|');
    expect(decodeQr(code, 1_900_000_000)).toEqual({ ok: false, reason: 'damaged' });
    expect(decodeQr(encodeQr(payload), 2_100_000_000)).toEqual({ ok: false, reason: 'expired' });
    expect(decodeQr('https://example.com')).toEqual({ ok: false, reason: 'not_crystal' });
  });
});

describe('app lock', () => {
  it('rejects weak passcodes', () => {
    expect(checkPasscodeStrength('111111')).toBe('repeated');
    expect(checkPasscodeStrength('123456')).toBe('sequence');
    expect(checkPasscodeStrength('12345')).toBe('length');
    expect(checkPasscodeStrength('482917')).toBeNull();
  });

  it('adds delays and signs out after five wrong attempts', () => {
    let state = { failedAttempts: 0, retryAfter: 0 };
    const outcomes = [];
    for (let i = 0; i < 5; i++) {
      const o = recordAttempt(state, false, 0);
      outcomes.push(o.kind === 'retry' ? o.waitMs : o.kind);
      if (o.kind === 'retry') state = o.state;
    }
    expect(outcomes).toEqual([0, 0, 30_000, 120_000, 'signed_out']);
  });
});

describe('passwords', () => {
  it('follows NCSC-style length rules', () => {
    expect(passwordProblem('short')).toMatch(/12 characters/);
    expect(passwordProblem('mypassword1234')).toMatch(/common/);
    expect(passwordProblem('granite-otter-lantern')).toBeNull();
  });
});

describe('categoriser inference', () => {
  const model: CategoriserModel = {
    version: 'test',
    classes: ['groceries', 'health'],
    vocabulary: { superstore: 0, pharmacy: 1 },
    classLogPrior: [Math.log(0.5), Math.log(0.5)],
    featureLogProb: [
      [Math.log(0.9), Math.log(0.1)],
      [Math.log(0.1), Math.log(0.9)],
    ],
    minConfidence: 0.5,
  };

  it('tokenises consistently with the Python trainer', () => {
    expect(tokenize('WELLSPRING PHARMACY LTD 0423')).toEqual([
      'wellspring',
      'pharmacy',
      'wellspring_pharmacy',
    ]);
  });

  it('predicts the most likely category', () => {
    expect(predictCategory(model, 'Wellspring Pharmacy').category).toBe('health');
  });

  it('returns "other" when there is no signal', () => {
    expect(predictCategory(model, 'Zzz Unknown')).toMatchObject({
      category: 'other',
      confidence: 0,
    });
  });
});

describe('fraud scoring', () => {
  const history = Array.from({ length: 30 }, (_, i) => ({
    amountPence: -(1000 + (i % 5) * 200),
    merchantName: 'Meadow Superstore',
    createdAt: `2026-11-${String((i % 28) + 1).padStart(2, '0')}T12:00:00.000Z`,
  }));

  it('scores an ordinary payment as low risk', () => {
    const f = extractFeatures(
      {
        amountPence: -1200,
        merchantName: 'Meadow Superstore',
        createdAt: '2026-12-10T13:00:00.000Z',
      },
      history,
      200_000,
    );
    expect(scoreRisk(f).level).toBe('low');
  });

  it('flags a large 3am payment to a new merchant and explains why', () => {
    const f = extractFeatures(
      {
        amountPence: -95_000,
        merchantName: 'QuickGift Cards',
        createdAt: '2026-12-10T03:10:00.000Z',
      },
      history,
      100_000,
    );
    const risk = scoreRisk(f);
    expect(risk.level).toBe('high');
    expect(risk.reasons).toContain('First payment to this merchant');
  });
});

describe('forecast and budgets', () => {
  it('projects month-end spend and safe daily spend', () => {
    const f = forecastMonth({
      today: '2026-12-15',
      spentSoFarPence: 60_000,
      discretionarySoFarPence: 45_000,
      historicalDailyPence: 2_500,
      upcomingRecurringPence: 1_099,
      budgetPence: 120_000,
    });
    expect(f.daysRemaining).toBe(16);
    expect(f.projectedTotalPence).toBeGreaterThan(60_000);
    expect(f.lowPence).toBeLessThan(f.highPence);
    expect(f.safeDailyPence).toBe(Math.floor((120_000 - 60_000 - 1_099) / 16));
  });

  it('builds monthly totals from the demo dataset, applying allocations', () => {
    const demo = buildDemoDataset();
    const lines = toSpendLines(
      demo.transactions,
      new Map(demo.allocations.map((a) => [a.transactionId, a])),
    );
    const months = monthlySpend(lines);
    expect(months).toHaveLength(6);
    expect(months.some((m) => (m.byCategory.clothing ?? 0) > 0)).toBe(true);
    const status = budgetStatus(months.at(-1), [{ category: 'groceries', limitPence: 1 }]);
    expect(status[0]?.state).toBe('over');
  });
});
