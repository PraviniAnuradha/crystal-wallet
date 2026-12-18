import { checkPasscodeStrength, PASSCODE_MESSAGES } from '@crystal/core';
import { useEffect, useState } from 'react';
import { PasscodeInput } from '../../components/PasscodeInput';
import { Button } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';
import { AuthShell } from '../auth/AuthShell';

/** First run on this device: choose a passcode, then optionally turn on biometrics. */
export function SetPasscode() {
  const { lock, user, setLockPhase, signOut } = useWallet();
  const [step, setStep] = useState<'create' | 'confirm' | 'biometrics'>('create');
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [error, setError] = useState<string>();
  const [bioAvailable, setBioAvailable] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void lock.biometricsAvailable().then(setBioAvailable);
  }, [lock]);

  if (!user) return null;

  const onCreate = (code: string) => {
    const problem = checkPasscodeStrength(code);
    if (problem) {
      setError(PASSCODE_MESSAGES[problem]);
      setFirst('');
      return;
    }
    setError(undefined);
    setStep('confirm');
  };

  const onConfirm = async (code: string) => {
    if (code !== first) {
      setError('The passcodes did not match. Start again.');
      setFirst('');
      setSecond('');
      setStep('create');
      return;
    }
    setBusy(true);
    await lock.setPasscode(user.uid, code);
    setBusy(false);
    if (bioAvailable) setStep('biometrics');
    else finish();
  };

  const finish = () => {
    lock.touch();
    setLockPhase('unlocked');
  };

  return (
    <AuthShell title={step === 'biometrics' ? 'Unlock faster' : 'Secure this device'}>
      <div className="stack">
        {step === 'create' ? (
          <>
            <p>
              Choose a 6-digit passcode. You will use it to unlock Crystal on this device and to
              approve payments.
            </p>
            <PasscodeInput
              key="create"
              label="New passcode"
              value={first}
              onChange={setFirst}
              onComplete={onCreate}
              error={error}
              autoFocus
            />
          </>
        ) : null}
        {step === 'confirm' ? (
          <>
            <p>Enter it again to confirm.</p>
            <PasscodeInput
              key="confirm"
              label="Confirm passcode"
              value={second}
              onChange={setSecond}
              onComplete={onConfirm}
              autoFocus
            />
            {busy ? <p role="status">Saving…</p> : null}
          </>
        ) : null}
        {step === 'biometrics' ? (
          <>
            <p>
              Use {lock.biometricLabel()} to unlock instead of typing your passcode. Your
              fingerprint or face never leaves this device.
            </p>
            <Button
              busy={busy}
              onClick={async () => {
                setBusy(true);
                await lock.setBiometricEnabled(user.uid, true, user.email);
                setBusy(false);
                finish();
              }}
            >
              Turn on biometrics
            </Button>
            <Button variant="ghost" onClick={finish}>
              Not now
            </Button>
          </>
        ) : null}
        {step !== 'biometrics' ? (
          <Button variant="ghost" onClick={signOut}>
            Sign out
          </Button>
        ) : null}
      </div>
    </AuthShell>
  );
}
