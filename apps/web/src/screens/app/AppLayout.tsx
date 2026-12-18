import { NavLink, Outlet } from 'react-router-dom';
import { Icon, Logo } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';

const NAV = [
  { to: '/', label: 'Overview', icon: 'home', end: true },
  { to: '/transactions', label: 'Transactions', icon: 'list' },
  { to: '/insights', label: 'Insights', icon: 'chart' },
  { to: '/pay', label: 'QR payments', icon: 'qr' },
  { to: '/cashback', label: 'Cashback', icon: 'gift' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
];

export function AppLayout() {
  const { lockNow, api } = useWallet();
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <nav className="sidebar" aria-label="Main">
        <div className="sidebar-head">
          <Logo />
          {api.mode === 'demo' ? <span className="demo-pill">Demo</span> : null}
        </div>
        <ul className="nav-list">
          {NAV.map((n) => (
            <li key={n.to}>
              <NavLink
                to={n.to}
                end={n.end}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <Icon name={n.icon} />
                <span>{n.label}</span>
              </NavLink>
            </li>
          ))}
          <li className="lock-li">
            <button type="button" className="nav-item" onClick={lockNow}>
              <Icon name="lock" />
              <span>Lock now</span>
            </button>
          </li>
        </ul>
      </nav>
      <main id="main" className="content" tabIndex={-1}>
        <div className="content-inner">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
