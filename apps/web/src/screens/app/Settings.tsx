import { checkPasscodeStrength, PASSCODE_MESSAGES } from '@crystal/core';
import { useEffect, useState } from 'react';
import { PasscodeInput } from '../../components/PasscodeInput';
import { Button, Card, PageTitle } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';

export function Settings() {
  const { user, lock, snapshot, toast, signOut, lockNow, api } = useWallet();
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioOn, setBioOn] = useState(false);
  const [changing, setChanging] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!user) return;
    void lock.biometricsAvailable().then(setBioAvailable);
    void lock.isBiometricEnabled(user.uid).then(setBioOn);
  }, [lock, user]);

  if (!user) return null;

  return (
    <>
      <PageTitle>Settings</PageTitle>
      <div className="grid-2">
        <Card className="stack" label="Security">
          <h2>Security</h2>
          <div className="setting">
            <div>
              <strong id="bio-label">Unlock with biometrics</strong>
              <p className="muted small">
                {bioAvailable ? lock.biometricLabel() : 'Not available on this device or browser'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={bioOn}
              aria-labelledby="bio-label"
              className="switch"
              disabled={!bioAvailable}
              onClick={async () => {
                const on = await lock.setBiometricEnabled(user.uid, !bioOn, user.email);
                setBioOn(on);
                toast(on ? 'Biometric unlock is on.' : 'Biometric unlock is off.');
              }}
            >
              <span />
            </button>
          </div>
          <div className="setting">
            <div>
              <strong>Auto-lock</strong>
              <p className="muted small">After 5 minutes without use, and when you leave the app</p>
            </div>
            <Button variant="secondary" onClick={lockNow}>
              Lock now
            </Button>
          </div>
          {changing ? (
            <PasscodeInput
              label="New 6-digit passcode"
              value={code}
              onChange={setCode}
              error={error}
              autoFocus
              onComplete={async (v) => {
                const p = checkPasscodeStrength(v);
                if (p) {
                  setError(PASSCODE_MESSAGES[p]);
                  setCode('');
                  return;
                }
                await lock.setPasscode(user.uid, v);
                setChanging(false);
                setCode('');
                setError(undefined);
                toast('Passcode changed.');
              }}
            />
          ) : (
            <Button variant="secondary" onClick={() => setChanging(true)}>
              Change passcode
            </Button>
          )}
        </Card>

        <Card className="stack" label="Account">
          <h2>Account</h2>
          <dl className="summary-list">
            <div>
              <dt>Name</dt>
              <dd>{snapshot.profile?.displayName}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{user.email}</dd>
            </div>
            <div>
              <dt>Identity check</dt>
              <dd>
                {snapshot.profile?.kycStatus === 'approved'
                  ? 'Verified'
                  : snapshot.profile?.kycStatus}
              </dd>
            </div>
            <div>
              <dt>Account</dt>
              <dd>Ending {snapshot.wallet?.accountLast4}</dd>
            </div>
            <div>
              <dt>Back end</dt>
              <dd>{api.mode === 'demo' ? 'Demo (in-memory)' : 'Firebase (europe-west2)'}</dd>
            </div>
          </dl>
          <Button variant="danger" onClick={signOut}>
            Sign out
          </Button>
        </Card>
      </div>
    </>
  );
}
