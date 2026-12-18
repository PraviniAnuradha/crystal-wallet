import { isCategory, type Category } from './categories';

/**
 * Transaction categoriser — inference side.
 *
 * The model is a Multinomial Naive Bayes classifier trained in Python
 * (`ml/src/crystal_ml/categoriser.py`) and exported to JSON. Running inference in
 * TypeScript lets the same model score transactions inside Cloud Functions with no
 * separate model server, keeping latency and cost low.
 *
 * The tokeniser here MUST stay identical to `tokenize()` in the Python trainer;
 * a parity test on both sides checks this using shared fixtures.
 */
export interface CategoriserModel {
  version: string;
  classes: string[];
  vocabulary: Record<string, number>;
  classLogPrior: number[];
  featureLogProb: number[][];
  /** Predictions below this confidence are sent to "other" for the customer to review. */
  minConfidence: number;
}

export interface CategoryPrediction {
  category: Category;
  confidence: number;
  modelVersion: string;
  /** Top alternatives, useful for "Did you mean…?" suggestions in the UI. */
  alternatives: { category: Category; confidence: number }[];
}

const STOPWORDS = new Set([
  'ltd',
  'limited',
  'plc',
  'uk',
  'the',
  'and',
  'of',
  'co',
  'gb',
  'www',
  'com',
]);

export function tokenize(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w.length > 1 && !/^\d+$/.test(w) && !STOPWORDS.has(w));
  const bigrams: string[] = [];
  for (let i = 0; i < words.length - 1; i++) bigrams.push(`${words[i]}_${words[i + 1]}`);
  return [...words, ...bigrams];
}

export function predictCategory(
  model: CategoriserModel,
  merchantName: string,
  description = '',
): CategoryPrediction {
  const counts = new Map<number, number>();
  for (const token of tokenize(`${merchantName} ${description}`)) {
    const idx = model.vocabulary[token];
    if (idx !== undefined) counts.set(idx, (counts.get(idx) ?? 0) + 1);
  }

  const logJoint = model.classes.map((_, c) => {
    let score = model.classLogPrior[c] ?? -Infinity;
    const row = model.featureLogProb[c] ?? [];
    for (const [idx, n] of counts) score += n * (row[idx] ?? 0);
    return score;
  });

  // Numerically stable softmax.
  const max = Math.max(...logJoint);
  const exps = logJoint.map((s) => Math.exp(s - max));
  const total = exps.reduce((a, b) => a + b, 0);
  const ranked = model.classes
    .map((cls, i) => ({ cls, p: (exps[i] ?? 0) / total }))
    .filter((r): r is { cls: Category; p: number } => isCategory(r.cls))
    .sort((a, b) => b.p - a.p);

  const top = ranked[0];
  const noSignal = counts.size === 0;
  const confident = top && !noSignal && top.p >= model.minConfidence;

  return {
    category: confident ? top.cls : 'other',
    confidence: noSignal ? 0 : (top?.p ?? 0),
    modelVersion: model.version,
    alternatives: ranked.slice(0, 3).map((r) => ({ category: r.cls, confidence: r.p })),
  };
}
