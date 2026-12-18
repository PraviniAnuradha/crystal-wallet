import { signInSchema, signUpSchema } from '@crystal/core';
import { DEMO_EMAIL, DEMO_PASSWORD, WalletError } from '@crystal/client';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { useWallet } from '../state';
import { useTheme } from '../theme';
import { Body, Button, Callout, ErrorBox, Field, H1, Screen } from '../ui';

function Brand() {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 9,
          backgroundColor: '#0E1A2B',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text
          style={{ color: '#7FB2FF', fontSize: 18 }}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          ◆
        </Text>
      </View>
      <Text style={{ fontSize: 19, fontWeight: '700', color: t.ink }}>Crystal Wallet</Text>
    </View>
  );
}

export function SignInScreen({ onCreate }: { onCreate: () => void }) {
  const { api } = useWallet();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const p = signInSchema.safeParse({ email, password });
    if (!p.success) return setError(p.error.issues[0]?.message ?? 'Check your details');
    setBusy(true);
    setError(null);
    try {
      await api.auth.signIn(p.data.email, p.data.password);
    } catch (e) {
      setError(e instanceof WalletError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Brand />
      <H1>Sign in</H1>
      <ErrorBox message={error} />
      <Field
        label="Email address"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        textContentType="username"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={submit}
      />
      <Button title="Sign in" onPress={submit} busy={busy} />
      <Button title="Create an account" variant="ghost" onPress={onCreate} />
      {api.mode === 'demo' ? (
        <Callout>
          <Body>
            <Text style={{ fontWeight: '700' }}>Trying the demo?</Text> Use a ready-made account
            with six months of history.
          </Body>
          <Button
            title="Fill in demo details"
            variant="secondary"
            onPress={() => {
              setEmail(DEMO_EMAIL);
              setPassword(DEMO_PASSWORD);
            }}
          />
        </Callout>
      ) : null}
    </Screen>
  );
}

export function SignUpScreen({ onBack }: { onBack: () => void }) {
  const { api } = useWallet();
  const t = useTheme();
  const [form, setForm] = useState({
    displayName: '',
    email: '',
    password: '',
    acceptTerms: false,
    marketingConsent: false,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const p = signUpSchema.safeParse(form);
    if (!p.success) return setError(p.error.issues[0]?.message ?? 'Check your details');
    setBusy(true);
    setError(null);
    try {
      await api.auth.signUp(p.data);
    } catch (e) {
      setError(e instanceof WalletError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = (label: string, value: boolean, onChange: (v: boolean) => void) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ true: t.accent }}
      />
      <Body style={{ flex: 1 }}>{label}</Body>
    </View>
  );

  return (
    <Screen>
      <Brand />
      <H1>Create your account</H1>
      <ErrorBox message={error} />
      <Field
        label="Your name"
        value={form.displayName}
        onChangeText={(v) => setForm({ ...form, displayName: v })}
        autoComplete="name"
      />
      <Field
        label="Email address"
        value={form.email}
        onChangeText={(v) => setForm({ ...form, email: v })}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
      />
      <Field
        label="Create a password"
        hint="At least 12 characters. Three random words work well."
        value={form.password}
        onChangeText={(v) => setForm({ ...form, password: v })}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
      />
      {toggle('I agree to the terms and the privacy notice', form.acceptTerms, (v) =>
        setForm({ ...form, acceptTerms: v }),
      )}
      {toggle('Send me offers by email (optional)', form.marketingConsent, (v) =>
        setForm({ ...form, marketingConsent: v }),
      )}
      <Button title="Create account" onPress={submit} busy={busy} />
      <Button title="I already have an account" variant="ghost" onPress={onBack} />
    </Screen>
  );
}

export function VerifyEmailScreen() {
  const { api, user, signOut } = useWallet();
  const [note, setNote] = useState<string | null>(null);
  return (
    <Screen>
      <Brand />
      <H1>Check your email</H1>
      <Body>
        We have sent a link to {user?.email}. Open it to confirm your email address, then come back
        here.
      </Body>
      {note ? (
        <Callout tone="warn">
          <Body>{note}</Body>
        </Callout>
      ) : null}
      <Button
        title="I have confirmed my email"
        onPress={async () => {
          const u = await api.auth.reload();
          if (!u?.emailVerified) setNote('We have not seen you click the link yet.');
        }}
      />
      <Button
        title="Send the link again"
        variant="secondary"
        onPress={() => api.auth.resendVerification()}
      />
      <Button title="Use a different account" variant="ghost" onPress={signOut} />
      {api.mode === 'demo' ? (
        <Body muted>Demo mode: no email is sent. Tap “I have confirmed my email”.</Body>
      ) : null}
    </Screen>
  );
}
