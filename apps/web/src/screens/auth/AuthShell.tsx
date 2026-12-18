import type { ReactNode } from 'react';
import { Logo } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';

export function AuthShell({
  title,
  children,
  aside,
}: {
  title: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  const { api } = useWallet();
  return (
    <div className="auth">
      <div className="auth-panel">
        <header className="auth-head">
          <Logo />
        </header>
        <main className="auth-main">
          <h1>{title}</h1>
          {children}
        </main>
        <footer className="auth-foot">
          Crystal Wallet is a portfolio project, not a regulated payment service.
        </footer>
      </div>
      <aside className="auth-aside" aria-label="About Crystal Wallet">
        {aside ?? (
          <div>
            <p className="eyebrow">Pay, split, save</p>
            <h2>Your money, sorted the way you actually spend it.</h2>
            <ul className="ticks">
              <li>Pay by QR in seconds</li>
              <li>Split one shop into groceries, clothes and medicine</li>
              <li>Smart categories and month-end forecasts</li>
              <li>Fraud alerts that explain themselves</li>
            </ul>
            {api.mode === 'demo' ? <p className="demo-pill">Demo mode: no real money</p> : null}
          </div>
        )}
      </aside>
    </div>
  );
}
