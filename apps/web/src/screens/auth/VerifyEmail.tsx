import { useState } from 'react';
import { Button } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';
import { AuthShell } from './AuthShell';

export function VerifyEmail() {
  const { api, user, signOut, toast } = useWallet();
  const [busy, setBusy] = useState(false);
  return (
    <AuthShell title="Check your email">
      <div className="stack">
        <p>
          We have sent a link to <strong>{user?.email}</strong>. Open it to confirm your email
          address, then come back here.
        </p>
        <Button
          busy={busy}
          onClick={async () => {
            setBusy(true);
            const u = await api.auth.reload();
            setBusy(false);
            if (!u?.emailVerified)
              toast('We have not seen you click the link yet. Check your inbox and spam folder.');
          }}
        >
          I have confirmed my email
        </Button>
        <Button
          variant="secondary"
          onClick={async () => {
            await api.auth.resendVerification();
            toast('We have sent a new link.');
          }}
        >
          Send the link again
        </Button>
        <Button variant="ghost" onClick={signOut}>
          Use a different account
        </Button>
        {api.mode === 'demo' ? (
          <p className="hint">Demo mode: no email is sent. Select “I have confirmed my email”.</p>
        ) : null}
      </div>
    </AuthShell>
  );
}
