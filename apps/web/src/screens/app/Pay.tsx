import {
  CATEGORY_META,
  decodeQr,
  formatGBP,
  LOCK_POLICY,
  parseGBP,
  type RiskAssessment,
} from '@crystal/core';
import { uuid, WalletError } from '@crystal/client';
import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PasscodeInput } from '../../components/PasscodeInput';
import { Button, Card, ErrorSummary, Field, Icon, PageTitle } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';

type Stage =
  | { kind: 'scan' }
  | { kind: 'confirm'; qr: string; amountPence: number | null; reference: string; key: string }
  | { kind: 'sca'; qr: string; amountPence: number; key: string; acknowledgeRisk: boolean }
  | { kind: 'risk'; qr: string; amountPence: number; key: string; risk: RiskAssessment }
  | {
      kind: 'done';
      amountPence: number;
      cashbackPence: number;
      category: string;
      balancePence: number;
      transactionId: string;
    };

export function Pay() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'request' ? 'request' : 'scan';
  return (
    <>
      <PageTitle>QR payments</PageTitle>
      <div role="tablist" aria-label="QR payments" className="segmented segmented-lg">
        <button role="tab" aria-selected={tab === 'scan'} onClick={() => setParams({})}>
          Scan to pay
        </button>
        <button
          role="tab"
          aria-selected={tab === 'request'}
          onClick={() => setParams({ tab: 'request' })}
        >
          Get paid
        </button>
      </div>
      <div role="tabpanel">{tab === 'scan' ? <ScanToPay /> : <RequestMoney />}</div>
    </>
  );
}

function ScanToPay() {
  const { api, lock, user, toast } = useWallet();
  const [stage, setStage] = useState<Stage>({ kind: 'scan' });
  const [manual, setManual] = useState('');
  const [amount, setAmount] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [passcode, setPasscode] = useState('');

  const onCode = (raw: string) => {
    setErrors([]);
    const decoded = decodeQr(raw);
    if (!decoded.ok) {
      setErrors([
        {
          not_crystal: 'This is not a Crystal Wallet payment code.',
          damaged: 'This code could not be read. Ask for a new one.',
          expired: 'This payment code has expired. Ask for a new one.',
          invalid: 'This payment code is not valid.',
        }[decoded.reason],
      ]);
      return;
    }
    setStage({
      kind: 'confirm',
      qr: raw,
      amountPence: decoded.payload.amountPence,
      reference: decoded.payload.reference,
      key: uuid(),
    });
  };

  const pay = async (qr: string, amountPence: number, key: string, acknowledgeRisk = false) => {
    setBusy(true);
    setErrors([]);
    try {
      const r = await api.payByQr({ qr, amountPence, idempotencyKey: key, acknowledgeRisk });
      if (r.status === 'needs_confirmation')
        setStage({ kind: 'risk', qr, amountPence, key, risk: r.risk });
      else setStage({ kind: 'done', ...r });
    } catch (e) {
      setErrors([
        e instanceof WalletError
          ? e.message
          : 'The payment did not go through. You have not been charged.',
      ]);
    } finally {
      setBusy(false);
    }
  };

  /** Strong Customer Authentication: re-check the person for larger payments. */
  const authorise = async (
    qr: string,
    amountPence: number,
    key: string,
    acknowledgeRisk = false,
  ) => {
    if (amountPence <= LOCK_POLICY.scaThresholdPence || !user)
      return pay(qr, amountPence, key, acknowledgeRisk);
    if (await lock.unlockWithBiometrics(user.uid)) {
      await api.auth.refreshSession();
      return pay(qr, amountPence, key, acknowledgeRisk);
    }
    setStage({ kind: 'sca', qr, amountPence, key, acknowledgeRisk });
  };

  if (stage.kind === 'done') {
    return (
      <Card className="stack narrow" label="Payment sent">
        <div role="status" className="success-head">
          <span className="success-icon">
            <Icon name="check" size={28} />
          </span>
          <h2>Payment sent</h2>
        </div>
        <p>
          You paid <strong>{formatGBP(stage.amountPence)}</strong> and earned{' '}
          <strong>{formatGBP(stage.cashbackPence)}</strong> cashback.
        </p>
        <p className="muted">
          Filed under{' '}
          {CATEGORY_META[stage.category as keyof typeof CATEGORY_META]?.label ?? stage.category}.
          New balance {formatGBP(stage.balancePence)}.
        </p>
        <div className="button-row">
          <Link className="btn btn-primary" to={`/transactions/${stage.transactionId}`}>
            View payment
          </Link>
          <Button variant="secondary" onClick={() => setStage({ kind: 'scan' })}>
            Pay someone else
          </Button>
        </div>
      </Card>
    );
  }

  if (stage.kind === 'risk') {
    return (
      <Card className="stack narrow" label="Check this payment">
        <div className="callout callout-warn" role="alert">
          <h2>
            <Icon name="alert" /> Stop and check this payment
          </h2>
          <p>We think this could be a scam because:</p>
          <ul>
            {stage.risk.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p>
            Scammers often ask for gift cards or urgent payments. A real company will never pressure
            you.
          </p>
        </div>
        <div className="button-row">
          <Button
            onClick={() => {
              setStage({ kind: 'scan' });
              toast('Payment cancelled. No money has left your account.');
            }}
          >
            Cancel payment
          </Button>
          <Button
            variant="danger"
            busy={busy}
            onClick={() => authorise(stage.qr, stage.amountPence, stage.key, true)}
          >
            I trust this payee, pay anyway
          </Button>
        </div>
      </Card>
    );
  }

  if (stage.kind === 'sca') {
    return (
      <Card className="stack narrow" label="Approve payment">
        <h2>Approve {formatGBP(stage.amountPence)}</h2>
        <p className="muted">
          For payments over {formatGBP(LOCK_POLICY.scaThresholdPence)} we check it is really you.
        </p>
        <ErrorSummary errors={errors} />
        <PasscodeInput
          label="Enter your passcode"
          value={passcode}
          onChange={setPasscode}
          autoFocus
          onComplete={async (code) => {
            setPasscode('');
            const r = await lock.unlockWithPasscode(user!.uid, code);
            if (r.kind === 'unlocked') {
              await api.auth.refreshSession();
              await pay(stage.qr, stage.amountPence, stage.key, stage.acknowledgeRisk);
            } else setErrors(['That passcode is not right.']);
          }}
        />
        <Button variant="ghost" onClick={() => setStage({ kind: 'scan' })}>
          Cancel
        </Button>
      </Card>
    );
  }

  if (stage.kind === 'confirm') {
    const fixed = stage.amountPence;
    const typed = parseGBP(amount);
    const final = fixed ?? typed;
    return (
      <Card className="stack narrow" label="Confirm payment">
        <ErrorSummary errors={errors} />
        <p className="muted">
          <Icon name="check" size={16} /> Crystal payment code recognised
          {stage.reference ? ` · ${stage.reference}` : ''}
        </p>
        {fixed ? (
          <p className="stat-xl">{formatGBP(fixed)}</p>
        ) : (
          <Field
            label="How much are you paying?"
            hint="In pounds, for example 12.50"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            autoFocus
          />
        )}
        <p className="callout callout-cashback">
          You will earn at least 1% cashback on this QR payment.
        </p>
        <div className="button-row">
          <Button
            busy={busy}
            disabled={!final}
            onClick={() => final && authorise(stage.qr, final, stage.key)}
          >
            {final ? `Pay ${formatGBP(final)}` : 'Pay'}
          </Button>
          <Button variant="secondary" onClick={() => setStage({ kind: 'scan' })}>
            Cancel
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="grid-2">
      <Card label="Scan a code">
        <Scanner onCode={onCode} />
      </Card>
      <Card className="stack" label="Other ways to pay">
        <ErrorSummary errors={errors} />
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            onCode(manual);
          }}
        >
          <Field
            label="Or paste a payment code"
            hint="Starts with CW1|"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
          />
          <Button type="submit" variant="secondary" disabled={!manual}>
            Continue
          </Button>
        </form>
        {api.sampleMerchantCodes().length ? (
          <div className="stack-sm">
            <h2 className="h3">Try a sample merchant</h2>
            {api.sampleMerchantCodes().map((s) => (
              <Button
                key={s.label}
                variant="ghost"
                className="btn-left"
                onClick={() => onCode(s.qr)}
              >
                <Icon name="qr" /> {s.label}
              </Button>
            ))}
          </div>
        ) : null}
      </Card>
    </div>
  );
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

/** Camera scanning with the browser's BarcodeDetector where supported. */
function Scanner({ onCode }: { onCode: (raw: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'idle' | 'on' | 'unsupported' | 'denied'>('idle');

  useEffect(() => {
    if (state !== 'on') return;
    const Detector = (
      window as unknown as {
        BarcodeDetector?: new (o: { formats: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;
    if (!Detector) {
      setState('unsupported');
      return;
    }
    let stream: MediaStream | undefined;
    let raf = 0;
    const detector = new Detector({ formats: ['qr_code'] });
    void navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then((s) => {
        stream = s;
        if (!video.current) return;
        video.current.srcObject = s;
        void video.current.play();
        const tick = async () => {
          if (video.current && video.current.readyState >= 2) {
            const found = await detector.detect(video.current).catch(() => []);
            if (found[0]) {
              onCode(found[0].rawValue);
              return;
            }
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      })
      .catch(() => setState('denied'));
    return () => {
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [state, onCode]);

  return (
    <div className="scanner">
      <div className="scanner-view">
        {state === 'on' ? (
          <video ref={video} muted playsInline aria-label="Camera view" />
        ) : (
          <span>Camera view</span>
        )}
      </div>
      {state === 'idle' ? (
        <Button onClick={() => setState('on')}>
          <Icon name="qr" /> Turn on camera
        </Button>
      ) : null}
      {state === 'unsupported' ? (
        <p className="hint">
          This browser cannot scan codes. Use the Crystal mobile app, or paste the code.
        </p>
      ) : null}
      {state === 'denied' ? (
        <p className="hint">
          Camera access was blocked. Allow it in your browser settings, or paste the code.
        </p>
      ) : null}
      <p className="hint">
        You will always see the amount and confirm before any money leaves your account.
      </p>
    </div>
  );
}

function RequestMoney() {
  const { api } = useWallet();
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [expires, setExpires] = useState<number | null>(null);
  const [error, setError] = useState<string>();

  const create = async () => {
    setError(undefined);
    const pence = amount.trim() ? parseGBP(amount) : null;
    if (amount.trim() && !pence) return setError('Enter an amount like 12.50, or leave it empty');
    try {
      const r = await api.createPaymentRequest(pence, reference.trim());
      setImage(
        await QRCode.toDataURL(r.qr, {
          errorCorrectionLevel: 'M',
          margin: 2,
          width: 280,
          color: { dark: '#0E1A2B', light: '#FFFFFF' },
        }),
      );
      setExpires(r.expiresAt);
    } catch (e) {
      setError(e instanceof WalletError ? e.message : 'Could not create a code.');
    }
  };

  return (
    <div className="grid-2">
      <Card className="stack" label="Request money">
        <h2>Get paid with a code</h2>
        <p className="muted">
          Show this code to anyone with Crystal Wallet. Codes expire after 15 minutes so they cannot
          be reused.
        </p>
        <Field
          label="Amount (optional)"
          hint="Leave empty to let the payer choose"
          inputMode="decimal"
          value={amount}
          error={error}
          onChange={(e) => setAmount(e.target.value)}
        />
        <Field
          label="Reference (optional)"
          maxLength={18}
          hint="Up to 18 letters or numbers, for example Dinner"
          value={reference}
          onChange={(e) => setReference(e.target.value.replace(/[^A-Za-z0-9 _-]/g, ''))}
        />
        <Button onClick={create}>Create code</Button>
      </Card>
      <Card className="qr-card" label="Your payment code">
        {image ? (
          <>
            <img
              src={image}
              width={280}
              height={280}
              alt={`Payment QR code${amount ? ` for £${amount}` : ''}`}
            />
            <p className="muted">
              Expires at{' '}
              {new Date((expires ?? 0) * 1000).toLocaleTimeString('en-GB', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
          </>
        ) : (
          <p className="muted">Your code will appear here.</p>
        )}
      </Card>
    </div>
  );
}
