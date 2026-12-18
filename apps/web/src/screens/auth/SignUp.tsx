import { signUpSchema } from '@crystal/core';
import { WalletError } from '@crystal/client';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button, ErrorSummary, Field } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';
import { AuthShell } from './AuthShell';

export function SignUp() {
  const { api } = useWallet();
  const [form, setForm] = useState({
    displayName: '',
    email: '',
    password: '',
    acceptTerms: false,
    marketingConsent: false,
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = signUpSchema.safeParse(form);
    if (!parsed.success) {
      const fe: Record<string, string> = {};
      for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
      setFieldErrors(fe);
      setErrors(Object.values(fe));
      return;
    }
    setFieldErrors({});
    setErrors([]);
    setBusy(true);
    try {
      await api.auth.signUp(parsed.data);
    } catch (err) {
      setErrors([
        err instanceof WalletError ? err.message : 'Something went wrong. Please try again.',
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Create your account">
      <form onSubmit={submit} noValidate className="stack">
        <ErrorSummary errors={errors} />
        <Field
          label="Your name"
          autoComplete="name"
          value={form.displayName}
          error={fieldErrors.displayName}
          onChange={(e) => setForm({ ...form, displayName: e.target.value })}
        />
        <Field
          label="Email address"
          type="email"
          autoComplete="email"
          value={form.email}
          error={fieldErrors.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <Field
          label="Create a password"
          type="password"
          autoComplete="new-password"
          hint="At least 12 characters. Three random words work well, for example river-lamp-oak."
          value={form.password}
          error={fieldErrors.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        <div className={`checkbox ${fieldErrors.acceptTerms ? 'field-error' : ''}`}>
          <input
            id="terms"
            type="checkbox"
            checked={form.acceptTerms}
            onChange={(e) => setForm({ ...form, acceptTerms: e.target.checked })}
          />
          <label htmlFor="terms">I agree to the terms and the privacy notice</label>
        </div>
        <div className="checkbox">
          <input
            id="mkt"
            type="checkbox"
            checked={form.marketingConsent}
            onChange={(e) => setForm({ ...form, marketingConsent: e.target.checked })}
          />
          <label htmlFor="mkt">Send me offers by email (optional, you can stop at any time)</label>
        </div>
        <Button type="submit" busy={busy}>
          Create account
        </Button>
        <p>
          Already have an account? <Link to="/sign-in">Sign in</Link>
        </p>
      </form>
    </AuthShell>
  );
}
