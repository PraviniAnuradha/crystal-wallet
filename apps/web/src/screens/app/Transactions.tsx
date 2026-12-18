import { CATEGORY_META, SPENDING_CATEGORIES, type Category } from '@crystal/core';
import { useMemo, useState } from 'react';
import { Button, Card, PageTitle, TxRow } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';

type Direction = 'all' | 'in' | 'out';

export function Transactions() {
  const { snapshot } = useWallet();
  const [query, setQuery] = useState('');
  const [direction, setDirection] = useState<Direction>('all');
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [shown, setShown] = useState(40);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return snapshot.transactions.filter((t) => {
      if (direction === 'in' && t.amountPence < 0) return false;
      if (direction === 'out' && t.amountPence > 0) return false;
      if (category !== 'all') {
        const split = snapshot.allocations.get(t.id);
        const cats = split ? split.items.map((i) => i.category) : [t.category];
        if (!cats.includes(category)) return false;
      }
      return (
        !q ||
        `${t.merchantName} ${CATEGORY_META[t.category].label} ${t.reference}`
          .toLowerCase()
          .includes(q)
      );
    });
  }, [snapshot, query, direction, category]);

  return (
    <>
      <PageTitle>Transactions</PageTitle>
      <Card label="Transaction history">
        <div className="filters">
          <div className="field grow">
            <label htmlFor="tx-search">Search</label>
            <input
              id="tx-search"
              type="search"
              placeholder="Merchant, category or reference"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="tx-cat">Category</label>
            <select
              id="tx-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as Category | 'all')}
            >
              <option value="all">All categories</option>
              {SPENDING_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].label}
                </option>
              ))}
            </select>
          </div>
          <div role="group" aria-label="Direction" className="segmented">
            {(['all', 'in', 'out'] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={direction === d}
                onClick={() => setDirection(d)}
              >
                {d === 'all' ? 'All' : d === 'in' ? 'Money in' : 'Money out'}
              </button>
            ))}
          </div>
        </div>
        <p role="status" className="muted">
          {rows.length} {rows.length === 1 ? 'transaction' : 'transactions'}
        </p>
        {rows.length ? (
          <ul className="tx-list">
            {rows.slice(0, shown).map((t) => (
              <TxRow key={t.id} tx={t} split={snapshot.allocations.has(t.id)} />
            ))}
          </ul>
        ) : (
          <div className="empty">
            <p>No transactions match your search.</p>
            <Button
              variant="secondary"
              onClick={() => {
                setQuery('');
                setDirection('all');
                setCategory('all');
              }}
            >
              Clear search and filters
            </Button>
          </div>
        )}
        {rows.length > shown ? (
          <Button variant="secondary" onClick={() => setShown(shown + 40)}>
            Show more
          </Button>
        ) : null}
      </Card>
    </>
  );
}
