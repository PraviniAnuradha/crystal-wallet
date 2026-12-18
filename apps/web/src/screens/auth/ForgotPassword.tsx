import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button, Field } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';
import { AuthShell } from './AuthShell';

export function ForgotPassword() {
  const { api } = useWallet();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await api.auth.sendPasswordReset(email.trim());
    setBusy(false);
    setSent(true);
  };

  return (
    <AuthShell title="Reset your password">
      {sent ? (
        <div className="stack" role="status">
          {/* Same message whether or not the account exists, so emails cannot be discovered. */}
          <p>
            If there is an account for <strong>{email}</strong>, we have sent a link to reset the
            password. It expires in 1 hour.
          </p>
          <p>
            <Link to="/sign-in">Back to sign in</Link>
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="stack" noValidate>
          <Field
            label="Email address"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" busy={busy} disabled={!email.includes('@')}>
            Send reset link
          </Button>
          <p>
            <Link to="/sign-in">Back to sign in</Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
