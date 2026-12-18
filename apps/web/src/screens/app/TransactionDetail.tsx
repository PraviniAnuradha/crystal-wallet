import { CATEGORY_META, formatGBP, formatSignedGBP } from '@crystal/core';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SplitEditor } from '../../components/SplitEditor';
import { Button, Card, CategoryTag, fullDate, Icon } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';

const METHOD: Record<string, string> = {
  qr_payment: 'QR payment',
  contactless: 'Contactless card',
  online_card: 'Online card payment',
  direct_debit: 'Direct Debit',
  faster_payment: 'Faster Payment',
  top_up: 'Debit card top-up',
  cashback: 'Cashback',
};

export function TransactionDetail() {
  const { id } = useParams();
  const { snapshot } = useWallet();
  const [editing, setEditing] = useState(false);
  const tx = snapshot.transactions.find((t) => t.id === id);
  const allocation = id ? snapshot.allocations.get(id) : undefined;

  if (!tx) {
    return (
      <Card>
        <p>We could not find that transaction.</p>
        <Link to="/transactions">Back to transactions</Link>
      </Card>
    );
  }
  const canSplit = tx.amountPence < 0 && tx.category !== 'transfers';

  return (
    <>
      <Link to="/transactions" className="back-link">
        <Icon name="back" size={18} /> Transactions
      </Link>
      <div className={editing ? 'grid-1' : 'grid-2-1'}>
        <Card label="Payment details">
          <div className="tx-head">
            <span className="avatar avatar-lg" aria-hidden="true">
              {tx.merchantName.replace(/^The /, '').charAt(0)}
            </span>
            <div>
              <h1 className="h2">{tx.merchantName}</h1>
              <p className="muted">{fullDate.format(new Date(tx.createdAt))}</p>
            </div>
            <p className={`amount amount-lg ${tx.amountPence > 0 ? 'amount-in' : ''}`}>
              {formatSignedGBP(tx.amountPence)}
            </p>
          </div>

          {tx.risk && tx.risk.level !== 'low' ? (
            <div className="callout callout-warn" role="note">
              <strong>
                <Icon name="alert" size={18} /> We checked this payment for fraud
              </strong>
              <ul>
                {tx.risk.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <p className="hint">Not you? Freeze your wallet in Settings and contact us.</p>
            </div>
          ) : null}

          <dl className="summary-list">
            <div>
              <dt>Bank category</dt>
              <dd>
                <CategoryTag category={tx.category} />
                {tx.categorySource === 'model' && tx.categoryConfidence ? (
                  <span className="muted">
                    {' '}
                    · AI, {Math.round(tx.categoryConfidence * 100)}% sure
                  </span>
                ) : null}
              </dd>
            </div>
            <div>
              <dt>Paid by</dt>
              <dd>{METHOD[tx.method] ?? tx.method}</dd>
            </div>
            <div>
              <dt>Cashback</dt>
              <dd>{tx.cashbackPence > 0 ? `${formatGBP(tx.cashbackPence)} earned` : 'None'}</dd>
            </div>
            <div>
              <dt>Reference</dt>
              <dd className="mono">{tx.reference}</dd>
            </div>
          </dl>
          <p className="hint">
            <Icon name="lock" size={14} /> This record cannot be changed. Splitting only changes how
            it counts in your budgets.
          </p>
        </Card>

        <Card label="Budget categories">
          <div className="row-between">
            <h2>How it counts in your budgets</h2>
            {canSplit && !editing ? (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Icon name="split" /> {allocation ? 'Edit split' : 'Split by item'}
              </Button>
            ) : null}
          </div>
          {editing ? (
            <SplitEditor tx={tx} allocation={allocation} onDone={() => setEditing(false)} />
          ) : allocation ? (
            <>
              <ul className="split-view">
                {allocation.items.map((i) => (
                  <li key={i.id}>
                    <span>{i.label || CATEGORY_META[i.category].label}</span>
                    <CategoryTag category={i.category} />
                    <span className="num">{formatGBP(i.amountPence)}</span>
                  </li>
                ))}
              </ul>
              <p className="hint">
                Split{' '}
                {allocation.version > 1
                  ? `and edited ${allocation.version - 1} ${allocation.version === 2 ? 'time' : 'times'}`
                  : ''}{' '}
                on {fullDate.format(new Date(allocation.updatedAt))}.
              </p>
            </>
          ) : (
            <>
              <p>
                All {formatGBP(Math.abs(tx.amountPence))} counts as{' '}
                <CategoryTag category={tx.category} />.
              </p>
              {canSplit ? (
                <p className="hint">
                  Bought groceries, clothes and medicine in one shop? Split it so each item counts
                  in the right budget.
                </p>
              ) : null}
            </>
          )}
        </Card>
      </div>
    </>
  );
}
