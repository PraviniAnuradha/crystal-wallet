import { CATEGORY_META, formatGBP } from '@crystal/core';
import { uuid, WalletError } from '@crystal/client';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { monthName, SpendChart } from '../../components/SpendChart';
import { Button, Card, Icon, PageTitle, TxRow } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';

export function Overview() {
  const { snapshot, insights, api, toast, user } = useWallet();
  const navigate = useNavigate();
  const [hidden, setHidden] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | undefined>(insights.current?.month);
  const wallet = snapshot.wallet;
  const month = insights.months.find((m) => m.month === selected) ?? insights.current;
  const { forecast } = insights;

  const topUp = async (pence: number) => {
    setBusy(pence);
    try {
      await api.topUp(pence, uuid());
      toast(`${formatGBP(pence)} added to your balance.`);
      setAddOpen(false);
    } catch (e) {
      toast(e instanceof WalletError ? e.message : 'Top-up failed. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageTitle action={<span className="muted">Account ending {wallet?.accountLast4}</span>}>
        Hello{user?.displayName ? `, ${user.displayName.split(' ')[0]}` : ''}
      </PageTitle>

      <div className="grid-2">
        <Card className="balance" label="Available balance">
          <div className="row-between">
            <span className="balance-label">Available balance</span>
            <button
              type="button"
              className="pill-btn"
              aria-pressed={hidden}
              onClick={() => setHidden(!hidden)}
            >
              <Icon name="eye" size={18} /> {hidden ? 'Show' : 'Hide'}
            </button>
          </div>
          <p className="balance-amount">
            {hidden ? '£ • • • •' : formatGBP(wallet?.balancePence ?? 0)}
          </p>
          <div className="button-row">
            <button
              type="button"
              className="btn btn-light"
              aria-expanded={addOpen}
              onClick={() => setAddOpen(!addOpen)}
            >
              Add money
            </button>
            <Link className="btn btn-outline-light" to="/pay">
              Scan to pay
            </Link>
            <Link className="btn btn-outline-light" to="/pay?tab=request">
              Get paid
            </Link>
          </div>
          {addOpen ? (
            <div className="topup">
              <p>Top up from your debit card</p>
              <div className="button-row">
                {[1000, 2000, 5000].map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="btn btn-outline-light"
                    onClick={() => topUp(p)}
                    disabled={busy !== null}
                    aria-busy={busy === p || undefined}
                  >
                    {formatGBP(p).replace('.00', '')}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </Card>

        <Card className="stack-sm" label="Month-end forecast">
          <span className="eyebrow">
            Forecast for {monthName(new Date().toISOString().slice(0, 7), 'long')}
          </span>
          <p className="stat">{formatGBP(forecast.projectedTotalPence)}</p>
          <p className="muted">
            Likely between {formatGBP(forecast.lowPence)} and {formatGBP(forecast.highPence)}, with{' '}
            {forecast.daysRemaining} days to go.
          </p>
          {forecast.safeDailyPence !== null ? (
            <p className={forecast.overBudget ? 'warn-text' : 'ok-text'}>
              <Icon name={forecast.overBudget ? 'alert' : 'check'} size={18} />{' '}
              {!forecast.overBudget
                ? `On track. You can spend about ${formatGBP(forecast.safeDailyPence)} a day.`
                : forecast.safeDailyPence > 0
                  ? `On track to go over budget. Try to keep to ${formatGBP(forecast.safeDailyPence)} a day.`
                  : 'You have used this month’s budget. Check Insights to see where it went.'}
            </p>
          ) : null}
          <Link to="/insights" className="text-link">
            See your insights
          </Link>
        </Card>
      </div>

      <div className="grid-2-1">
        <Card label="Monthly spending">
          <div className="row-between">
            <h2>Monthly spending</h2>
            <span className="muted">Select a month</span>
          </div>
          <SpendChart months={insights.months} selected={month?.month} onSelect={setSelected} />
          {month ? (
            <div className="breakdown">
              <div className="row-between">
                <strong>{monthName(month.month, 'long')}</strong>
                <strong className="stat-sm">{formatGBP(month.totalPence)}</strong>
              </div>
              <ul className="bars">
                {Object.entries(month.byCategory)
                  .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
                  .slice(0, 6)
                  .map(([cat, pence]) => (
                    <li key={cat}>
                      <div className="row-between">
                        <span>{CATEGORY_META[cat as keyof typeof CATEGORY_META].label}</span>
                        <span className="num">{formatGBP(pence ?? 0)}</span>
                      </div>
                      <div className="meter">
                        <span
                          style={{
                            width: `${((pence ?? 0) / month.totalPence) * 100}%`,
                            background: CATEGORY_META[cat as keyof typeof CATEGORY_META].colour,
                          }}
                        />
                      </div>
                    </li>
                  ))}
              </ul>
            </div>
          ) : null}
        </Card>

        <Card label="Recent transactions">
          <div className="row-between">
            <h2>Recent</h2>
            <Link to="/transactions" className="text-link">
              View all
            </Link>
          </div>
          <ul className="tx-list">
            {snapshot.transactions.slice(0, 6).map((t) => (
              <TxRow key={t.id} tx={t} split={snapshot.allocations.has(t.id)} />
            ))}
          </ul>
          <div className="cashback-mini">
            <span>
              Cashback ready: <strong>{formatGBP(wallet?.cashbackPence ?? 0)}</strong>
            </span>
            <Button variant="cashback" onClick={() => navigate('/cashback')}>
              View
            </Button>
          </div>
        </Card>
      </div>
    </>
  );
}
