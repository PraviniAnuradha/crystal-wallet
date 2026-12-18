import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Toast } from './components/ui';
import { AppLayout } from './screens/app/AppLayout';
import { Cashback } from './screens/app/Cashback';
import { Insights } from './screens/app/Insights';
import { Overview } from './screens/app/Overview';
import { Pay } from './screens/app/Pay';
import { Settings } from './screens/app/Settings';
import { TransactionDetail } from './screens/app/TransactionDetail';
import { Transactions } from './screens/app/Transactions';
import { ForgotPassword } from './screens/auth/ForgotPassword';
import { SignIn } from './screens/auth/SignIn';
import { SignUp } from './screens/auth/SignUp';
import { VerifyEmail } from './screens/auth/VerifyEmail';
import { Kyc } from './screens/kyc/Kyc';
import { LockScreen } from './screens/lock/LockScreen';
import { SetPasscode } from './screens/lock/SetPasscode';
import { useWallet } from './state/WalletProvider';

/**
 * Route guard order (each step must pass before the next):
 *   signed in → email verified → app lock set up → unlocked → KYC approved → app
 */
function Gate() {
  const { user, authReady, snapshot, lockPhase } = useWallet();
  const location = useLocation();

  if (!authReady || (user && (lockPhase === 'checking' || snapshot.status === 'loading'))) {
    return (
      <div className="splash" role="status" aria-live="polite">
        Loading Crystal Wallet…
      </div>
    );
  }
  if (!user) return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
  if (!user.emailVerified) return <VerifyEmail />;
  if (lockPhase === 'needs_setup') return <SetPasscode />;
  if (lockPhase === 'locked') return <LockScreen />;
  if (snapshot.profile?.kycStatus !== 'approved') return <Kyc />;
  return <AppLayout />;
}

export function App() {
  const { toastMessage, user } = useWallet();
  return (
    <>
      <Routes>
        <Route path="/sign-in" element={user ? <Navigate to="/" replace /> : <SignIn />} />
        <Route path="/sign-up" element={user ? <Navigate to="/" replace /> : <SignUp />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route element={<Gate />}>
          <Route index element={<Overview />} />
          <Route path="transactions" element={<Transactions />} />
          <Route path="transactions/:id" element={<TransactionDetail />} />
          <Route path="insights" element={<Insights />} />
          <Route path="pay" element={<Pay />} />
          <Route path="cashback" element={<Cashback />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <Toast message={toastMessage} />
    </>
  );
}
