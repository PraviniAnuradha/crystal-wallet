import { signInSchema } from '@crystal/core';
import { DEMO_EMAIL, DEMO_PASSWORD, WalletError } from '@crystal/client';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button, ErrorSummary, Field } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';
import { AuthShell } from './AuthShell';

export function SignIn() {
  const { api } = useWallet();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) return setErrors(parsed.error.issues.map((i) => i.message));
    setErrors([]);
    setBusy(true);
    try {
      await api.auth.signIn(parsed.data.email, parsed.data.password);
    } catch (err) {
      setErrors([
        err instanceof WalletError ? err.message : 'Something went wrong. Please try again.',
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Sign in">
      <form onSubmit={submit} noValidate className="stack">
        <ErrorSummary errors={errors} />
        <Field
          label="Email address"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" busy={busy}>
          Sign in
        </Button>
        <p>
          <Link to="/forgot-password">Forgotten your password?</Link>
        </p>
        <p>
          New to Crystal? <Link to="/sign-up">Create an account</Link>
        </p>
      </form>
      {api.mode === 'demo' ? (
        <div className="callout">
          <p>
            <strong>Trying the demo?</strong> Use a ready-made account with six months of history.
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setEmail(DEMO_EMAIL);
              setPassword(DEMO_PASSWORD);
            }}
          >
            Fill in demo details
          </Button>
        </div>
      ) : null}
    </AuthShell>
  );
}
