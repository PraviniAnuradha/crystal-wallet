import { describe, expect, it } from 'vitest';
import fixtures from './fixtures/tokenize.json';
import model from '../model/categoriser.json';
import { predictCategory, tokenize, type CategoriserModel } from '../src';

describe('Python ↔ TypeScript parity', () => {
  it.each(fixtures)('tokenises "$input" exactly like the trainer', ({ input, tokens }) => {
    expect(tokenize(input)).toEqual(tokens);
  });
});

describe('shipped categoriser model', () => {
  const m = model as unknown as CategoriserModel;

  it('has consistent dimensions', () => {
    const vocabSize = Object.keys(m.vocabulary).length;
    expect(m.featureLogProb).toHaveLength(m.classes.length);
    for (const row of m.featureLogProb) expect(row).toHaveLength(vocabSize);
  });

  it.each([
    ['WELLSPRING PHARMACY', 'health'],
    ['NORTHLINE RAIL', 'transport'],
    ['THREAD LOOM BOUTIQUE', 'clothing'],
    ['BRAMBLE COFFEE', 'eating_out'],
    ['GREENFIELDS SUPERMARKET', 'groceries'],
  ])('categorises %s as %s', (merchant, expected) => {
    expect(predictCategory(m, merchant).category).toBe(expected);
  });
});
