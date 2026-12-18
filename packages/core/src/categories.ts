export const CATEGORIES = [
  'groceries',
  'eating_out',
  'transport',
  'bills',
  'shopping',
  'clothing',
  'health',
  'entertainment',
  'household',
  'personal_care',
  'income',
  'transfers',
  'other',
] as const;

export type Category = (typeof CATEGORIES)[number];

/** Categories a customer can allocate spending to (income/transfers excluded). */
export const SPENDING_CATEGORIES = CATEGORIES.filter(
  (c): c is Exclude<Category, 'income' | 'transfers'> => c !== 'income' && c !== 'transfers',
);

export interface CategoryMeta {
  label: string;
  /** Colour with at least 3:1 contrast against white for chart marks. */
  colour: string;
  icon: string;
}

export const CATEGORY_META: Record<Category, CategoryMeta> = {
  groceries: { label: 'Groceries', colour: '#1F6E43', icon: 'basket' },
  eating_out: { label: 'Eating out', colour: '#A3460A', icon: 'cup' },
  transport: { label: 'Transport', colour: '#1F4FD8', icon: 'train' },
  bills: { label: 'Bills', colour: '#5B3E9E', icon: 'receipt' },
  shopping: { label: 'Shopping', colour: '#9C2B6B', icon: 'bag' },
  clothing: { label: 'Clothing', colour: '#B0336A', icon: 'shirt' },
  health: { label: 'Health & pharmacy', colour: '#0B6E6E', icon: 'pill' },
  entertainment: { label: 'Entertainment', colour: '#7A4A00', icon: 'ticket' },
  household: { label: 'Household', colour: '#4A5568', icon: 'home' },
  personal_care: { label: 'Personal care', colour: '#8A3FA0', icon: 'sparkle' },
  income: { label: 'Income', colour: '#0A6B4B', icon: 'arrow-in' },
  transfers: { label: 'Transfers', colour: '#2D3748', icon: 'swap' },
  other: { label: 'Other', colour: '#6B7280', icon: 'dots' },
};

export function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value);
}
