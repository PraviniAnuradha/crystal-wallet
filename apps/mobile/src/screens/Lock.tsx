import { checkPasscodeStrength, PASSCODE_MESSAGES } from '@crystal/core';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useState } from 'react';
import { useWallet } from '../state';
import { Body, Button, Callout, H1, PasscodeField, Screen } from '../ui';

export function SetPasscodeScreen() {
  const { lock, user, setLockPhase, signOut } = useWallet();
  const [step, setStep] = useState<'create' | 'confirm' | 'bio'>('create');
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (!user) return null;

  const finish = () => {
    lock.touch();
    setLockPhase('unlocked');
  };

  return (
    <Screen>
      <H1>{step === 'bio' ? 'Unlock faster' : 'Secure this phone'}</H1>
      {step === 'create' ? (
        <>
          <Body>
            Choose a 6-digit passcode. You will use it to unlock Crystal and approve payments.
          </Body>
          <PasscodeField
            key="c1"
            label="New passcode"
            value={first}
            onChange={setFirst}
            error={error}
            autoFocus
            onComplete={(v) => {
              const p = checkPasscodeStrength(v);
              if (p) {
                setError(PASSCODE_MESSAGES[p]);
                setFirst('');
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
              } else {
                setError(undefined);
                setStep('confirm');
              }
            }}
          />
        </>
      ) : null}
      {step === 'confirm' ? (
        <>
          <Body>Enter it again to confirm.</Body>
          <PasscodeField
            key="c2"
            label="Confirm passcode"
            value={second}
            onChange={setSecond}
            autoFocus
            onComplete={async (v) => {
              if (v !== first) {
                setError('The passcodes did not match. Start again.');
                setFirst('');
                setSecond('');
                setStep('create');
                return;
              }
              setBusy(true);
              await lock.setPasscode(user.uid, v);
              setBusy(false);
              if (await lock.biometricsAvailable()) setStep('bio');
              else finish();
            }}
          />
          {busy ? <Body muted>Saving securely…</Body> : null}
        </>
      ) : null}
      {step === 'bio' ? (
        <>
          <Body>
            Use Face ID or your fingerprint to unlock instead of typing your passcode. Your
            biometric data never leaves this phone.
          </Body>
          <Button
            title="Turn on biometrics"
            onPress={async () => {
              await lock.setBiometricEnabled(user.uid, true, user.email);
              finish();
            }}
          />
          <Button title="Not now" variant="ghost" onPress={finish} />
        </>
      ) : (
        <Button title="Sign out" variant="ghost" onPress={signOut} />
      )}
    </Screen>
  );
}

export function LockScreen() {
  const { lock, user, api, setLockPhase, signOut } = useWallet();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [bio, setBio] = useState(false);

  const unlocked = useCallback(async () => {
    await api.auth.refreshSession();
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setLockPhase('unlocked');
  }, [api, setLockPhase]);

  const tryBio = useCallback(async () => {
    if (user && (await lock.unlockWithBiometrics(user.uid))) await unlocked();
  }, [lock, user, unlocked]);

  useEffect(() => {
    if (!user) return;
    void lock.isBiometricEnabled(user.uid).then((on) => {
      setBio(on);
      if (on) void tryBio();
    });
  }, [lock, user, tryBio]);

  if (!user) return null;

  return (
    <Screen>
      <H1>Welcome back{user.displayName ? `, ${user.displayName.split(' ')[0]}` : ''}</H1>
      <Body muted>Crystal locks after 5 minutes without use, and when you leave the app.</Body>
      <PasscodeField
        label="Enter your passcode"
        value={code}
        onChange={setCode}
        error={error}
        autoFocus={!bio}
        onComplete={async (v) => {
          const r = await lock.unlockWithPasscode(user.uid, v);
          setCode('');
          if (r.kind === 'unlocked') return unlocked();
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          if (r.kind === 'retry')
            setError(
              `That passcode is not right. ${r.attemptsLeft} ${r.attemptsLeft === 1 ? 'try' : 'tries'} left.${r.waitMs ? ` Wait ${r.waitMs / 1000} seconds.` : ''}`,
            );
          if (r.kind === 'wait')
            setError(`Too many attempts. Try again in ${Math.ceil(r.waitMs / 1000)} seconds.`);
          if (r.kind === 'signed_out') await signOut();
        }}
      />
      {bio ? (
        <Button title="Use Face ID or fingerprint" variant="secondary" onPress={tryBio} />
      ) : null}
      <Callout>
        <Body>Forgotten your passcode? Sign in again with your email and password.</Body>
      </Callout>
      <Button title="Sign in again" variant="ghost" onPress={signOut} />
    </Screen>
  );
}
