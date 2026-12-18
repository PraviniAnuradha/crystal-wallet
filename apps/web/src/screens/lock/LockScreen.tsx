import { useCallback, useEffect, useState } from 'react';
import { PasscodeInput } from '../../components/PasscodeInput';
import { Button, Icon, Logo } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';

export function LockScreen() {
  const { lock, user, api, setLockPhase, signOut } = useWallet();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [waitUntil, setWaitUntil] = useState(0);
  const [bio, setBio] = useState(false);
  const [now, setNow] = useState(Date.now());

  const unlocked = useCallback(async () => {
    await api.auth.refreshSession(); // fresh token = recent authentication for SCA
    setLockPhase('unlocked');
  }, [api, setLockPhase]);

  const tryBiometrics = useCallback(async () => {
    if (user && (await lock.unlockWithBiometrics(user.uid))) await unlocked();
  }, [lock, user, unlocked]);

  useEffect(() => {
    if (!user) return;
    void lock.isBiometricEnabled(user.uid).then((on) => {
      setBio(on);
      if (on) void tryBiometrics();
    });
  }, [lock, user, tryBiometrics]);

  useEffect(() => {
    if (waitUntil <= now) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [waitUntil, now]);

  if (!user) return null;
  const waitSeconds = Math.max(0, Math.ceil((waitUntil - now) / 1000));

  const submit = async (value: string) => {
    const r = await lock.unlockWithPasscode(user.uid, value);
    setCode('');
    switch (r.kind) {
      case 'unlocked':
        return unlocked();
      case 'retry':
        setError(
          `That passcode is not right. ${r.attemptsLeft} ${r.attemptsLeft === 1 ? 'try' : 'tries'} left before you need to sign in again.`,
        );
        if (r.waitMs) {
          setWaitUntil(Date.now() + r.waitMs);
          setNow(Date.now());
        }
        return;
      case 'wait':
        setWaitUntil(Date.now() + r.waitMs);
        setNow(Date.now());
        return;
      case 'signed_out':
        return signOut();
    }
  };

  return (
    <div className="lock-screen">
      <main className="lock-card" aria-labelledby="lock-title">
        <Logo />
        <div className="lock-icon" aria-hidden="true">
          <Icon name="lock" size={28} />
        </div>
        <h1 id="lock-title">
          Welcome back{user.displayName ? `, ${user.displayName.split(' ')[0]}` : ''}
        </h1>
        <p className="hint">
          Crystal locks itself after 5 minutes without use to keep your money safe.
        </p>
        {waitSeconds > 0 ? (
          <p role="status" className="callout">
            Too many attempts. Try again in {waitSeconds} seconds.
          </p>
        ) : (
          <PasscodeInput
            label="Enter your passcode"
            value={code}
            onChange={setCode}
            onComplete={submit}
            error={error}
            autoFocus={!bio}
          />
        )}
        {bio ? (
          <Button variant="secondary" onClick={tryBiometrics}>
            <Icon name="fingerprint" /> Unlock with biometrics
          </Button>
        ) : null}
        <Button variant="ghost" onClick={signOut}>
          Forgotten passcode? Sign in again
        </Button>
      </main>
    </div>
  );
}
