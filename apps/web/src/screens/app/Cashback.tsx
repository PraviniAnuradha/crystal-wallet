import { formatGBP } from '@crystal/core';
import { useState } from 'react';
import { Button, Card, Icon, PageTitle } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';

const dateFmt = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

export function Cashback() {
  const { snapshot, api, toast } = useWallet();
  const [busy, setBusy] = useState(false);
  const cashback = snapshot.wallet?.cashbackPence ?? 0;
  const monthKey = new Date().toISOString().slice(0, 7);
  const earned = snapshot.transactions.filter(
    (t) => t.cashbackPence > 0 && t.createdAt.startsWith(monthKey),
  );

  return (
    <>
      <PageTitle>Cashback</PageTitle>
      <div className="grid-2">
        <Card className="cashback-card stack-sm" label="Cashback balance">
          <span className="eyebrow">Ready to use</span>
          <p className="stat-xl">{formatGBP(cashback)}</p>
          <p>Earn 1% on every QR payment, plus more with the offers you turn on.</p>
          <Button
            variant="cashback"
            disabled={cashback <= 0}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              const r = await api.moveCashback();
              setBusy(false);
              toast(`${formatGBP(r.movedPence)} moved to your balance.`);
            }}
          >
            Move to balance
          </Button>
        </Card>
        <Card label="Earned this month">
          <div className="row-between">
            <h2>Earned this month</h2>
            <strong className="num">
              {formatGBP(earned.reduce((a, t) => a + t.cashbackPence, 0))}
            </strong>
          </div>
          <ul className="simple-list">
            {earned.slice(0, 8).map((t) => (
              <li key={t.id} className="row-between">
                <span>
                  {t.merchantName}{' '}
                  <span className="muted small">
                    {new Date(t.createdAt).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                    })}
                  </span>
                </span>
                <span className="num amount-in">+{formatGBP(t.cashbackPence)}</span>
              </li>
            ))}
            {!earned.length ? <li className="muted">Pay by QR to start earning.</li> : null}
          </ul>
        </Card>
      </div>

      <h2>Offers</h2>
      <div className="offer-grid">
        {snapshot.offers.map((o) => (
          <Card key={o.id} className="offer">
            <div className="row-between">
              <strong>{o.merchantName}</strong>
              <span className="offer-rate">{o.ratePercent}%</span>
            </div>
            <p className="muted">{o.detail}</p>
            <p className="small muted">Ends {dateFmt.format(new Date(o.endsAt))}</p>
            <button
              type="button"
              className={`btn ${o.active ? 'btn-activated' : 'btn-cashback'}`}
              aria-pressed={o.active}
              onClick={() => api.setOfferActive(o.id, !o.active)}
            >
              {o.active ? (
                <>
                  <Icon name="check" size={18} /> Activated
                </>
              ) : (
                'Activate'
              )}
            </button>
          </Card>
        ))}
      </div>
    </>
  );
}
