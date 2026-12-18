/**
 * Money is always handled as an integer number of pence.
 * Floating-point pounds are never stored or summed, which avoids rounding drift
 * (0.1 + 0.2 !== 0.3) — a standard requirement in UK payments code.
 */
export type Pence = number;

export const MAX_SINGLE_PAYMENT_PENCE: Pence = 1_000_000; // £10,000 per payment (demo limit)

export function assertPence(value: number, label = 'amount'): asserts value is Pence {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a whole number of pence`);
  }
}

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

/** Formats pence as £1,234.56. Uses a true minus sign for negatives. */
export function formatGBP(pence: Pence): string {
  assertPence(pence);
  const formatted = gbp.format(Math.abs(pence) / 100);
  return pence < 0 ? `−${formatted}` : formatted;
}

/** Formats with an explicit + or − so direction never relies on colour alone (WCAG 1.4.1). */
export function formatSignedGBP(pence: Pence): string {
  assertPence(pence);
  return pence < 0 ? `−${gbp.format(-pence / 100)}` : `+${gbp.format(pence / 100)}`;
}

/**
 * Parses user input such as "12", "12.5", "£1,234.50" into pence.
 * Returns null for anything ambiguous rather than guessing.
 */
export function parseGBP(input: string): Pence | null {
  const cleaned = input.trim().replace(/^£/, '').replace(/,/g, '');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

export function sumPence(values: readonly Pence[]): Pence {
  return values.reduce((total, v) => {
    assertPence(v);
    return total + v;
  }, 0);
}

/** Percentage of an amount in pence, rounded half-up to the nearest penny. */
export function percentOf(pence: Pence, percent: number): Pence {
  assertPence(pence);
  return Math.round((pence * percent) / 100);
}
