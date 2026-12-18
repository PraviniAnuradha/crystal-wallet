import {
  CATEGORY_META,
  formatGBP,
  parseGBP,
  SPENDING_CATEGORIES,
  type Category,
} from '@crystal/core';
import { WalletError } from '@crystal/client';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { monthName, SpendChart } from '../../components/SpendChart';
import { Button, Card, Icon, PageTitle } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';

export function Insights() {
  const { insights, snapshot, api, toast } = useWallet();
  const [selected, setSelected] = useState<string | undefined>(insights.current?.month);
  const [editing, setEditing] = useState<Category | null>(null);
  const [amount, setAmount] = useState('');
  const month = insights.months.find((m) => m.month === selected) ?? insights.current;
  const { forecast } = insights;
  const unsplit = snapshot.transactions.filter(
    (t) =>
      t.amountPence < -2000 &&
      ['groceries', 'shopping'].includes(t.category) &&
      !snapshot.allocations.has(t.id) &&
      t.createdAt.startsWith(insights.current?.month ?? '-'),
  );

  const saveBudget = async (category: Category) => {
    const pence = amount.trim() === '' ? null : parseGBP(amount);
    if (pence === null && amount.trim() !== '') return toast('Enter an amount like 150 or 150.00');
    try {
      await api.setBudget(category, pence);
      toast(
        pence
          ? `${CATEGORY_META[category].label} budget set to ${formatGBP(pence)}.`
          : 'Budget removed.',
      );
      setEditing(null);
    } catch (e) {
      toast(e instanceof WalletError ? e.message : 'Could not save the budget.');
    }
  };

  return (
    <>
      <PageTitle>Insights</PageTitle>

      <div className="grid-3">
        <Card className="stack-sm">
          <span className="eyebrow">Spent this month</span>
          <p className="stat">{formatGBP(insights.current?.totalPence ?? 0)}</p>
        </Card>
        <Card className="stack-sm">
          <span className="eyebrow">Forecast by month end</span>
          <p className="stat">{formatGBP(forecast.projectedTotalPence)}</p>
          <p className="muted">
            Range {formatGBP(forecast.lowPence)} to {formatGBP(forecast.highPence)}
          </p>
        </Card>
        <Card className="stack-sm">
          <span className="eyebrow">Payments you have split</span>
          <p className="stat">{insights.splitCount}</p>
          <p className="muted">Splits make these numbers more accurate</p>
        </Card>
      </div>

      {unsplit.length ? (
        <div className="callout" role="note">
          <strong>
            <Icon name="split" size={18} /> Mixed shop?
          </strong>{' '}
          {unsplit.length} larger supermarket or shopping{' '}
          {unsplit.length === 1 ? 'payment' : 'payments'} this month{' '}
          {unsplit.length === 1 ? 'is' : 'are'} all counted as one category.{' '}
          <Link to={`/transactions/${unsplit[0]!.id}`}>Split the latest one</Link>
        </div>
      ) : null}

      <div className="grid-2-1">
        <Card label="Spending by month">
          <h2>Spending by month</h2>
          <SpendChart months={insights.months} selected={month?.month} onSelect={setSelected} />
          {month ? (
            <table className="table">
              <caption>{monthName(month.month, 'long')} by category, after your splits</caption>
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  <th scope="col" className="num">
                    Spent
                  </th>
                  <th scope="col" className="num">
                    Share
                  </th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(month.byCategory)
                  .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
                  .map(([c, p]) => (
                    <tr key={c}>
                      <th scope="row">
                        <span
                          className="dot"
                          style={{ background: CATEGORY_META[c as Category].colour }}
                          aria-hidden="true"
                        />{' '}
                        {CATEGORY_META[c as Category].label}
                      </th>
                      <td className="num">{formatGBP(p ?? 0)}</td>
                      <td className="num">{Math.round(((p ?? 0) / month.totalPence) * 100)}%</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : null}
        </Card>

        <Card label="Budgets">
          <h2>Budgets this month</h2>
          <ul className="budget-list">
            {SPENDING_CATEGORIES.filter((c) => c !== 'other').map((c) => {
              const b = insights.budgets.find((x) => x.category === c);
              const spent = insights.current?.byCategory[c] ?? 0;
              return (
                <li key={c}>
                  <div className="row-between">
                    <span>{CATEGORY_META[c].label}</span>
                    <span className="num">
                      {formatGBP(spent)}
                      {b ? <span className="muted"> of {formatGBP(b.limitPence)}</span> : null}
                    </span>
                  </div>
                  {b ? (
                    <>
                      <div className={`meter meter-${b.state}`}>
                        <span style={{ width: `${Math.min(100, b.usage * 100)}%` }} />
                      </div>
                      <p className={`small ${b.state === 'over' ? 'warn-text' : 'muted'}`}>
                        {b.state === 'over'
                          ? `${formatGBP(-b.remainingPence)} over`
                          : `${formatGBP(b.remainingPence)} left`}
                      </p>
                    </>
                  ) : null}
                  {editing === c ? (
                    <div className="inline-form">
                      <label htmlFor={`b-${c}`} className="visually-hidden">
                        Monthly budget for {CATEGORY_META[c].label} in pounds
                      </label>
                      <input
                        id={`b-${c}`}
                        inputMode="decimal"
                        placeholder="e.g. 150"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        autoFocus
                      />
                      <Button onClick={() => saveBudget(c)}>Save</Button>
                      <Button variant="ghost" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="link small"
                      onClick={() => {
                        setEditing(c);
                        setAmount(b ? String(b.limitPence / 100) : '');
                      }}
                    >
                      {b ? 'Change budget' : 'Set a budget'}
                      <span className="visually-hidden"> for {CATEGORY_META[c].label}</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </>
  );
}
