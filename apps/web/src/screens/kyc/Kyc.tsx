import {
  DOCUMENT_LABELS,
  KYC_STEPS,
  kycSubmissionSchema,
  normalisePostcode,
  type KycStep,
} from '@crystal/core';
import { WalletError, type KycDetails } from '@crystal/client';
import { useState, type FormEvent } from 'react';
import { Button, ErrorSummary, Field, Icon } from '../../components/ui';
import { useWallet } from '../../state/WalletProvider';
import { AuthShell } from '../auth/AuthShell';

type DocType = KycDetails['documentType'];

const STEP_TITLES: Record<KycStep, string> = {
  details: 'Your details',
  address: 'Your home address',
  document: 'Photo ID',
  selfie: 'Take a selfie',
  review: 'Check your answers',
};

/**
 * UK identity verification (KYC), in GOV.UK "one thing per page" style.
 * Validation uses the same schema as the server; the server checks everything again.
 */
export function Kyc() {
  const { api, snapshot, signOut } = useWallet();
  const status = snapshot.profile?.kycStatus ?? 'not_started';
  const [started, setStarted] = useState(false);
  const [step, setStep] = useState<KycStep>('details');
  const [d, setD] = useState({
    legalFirstName: '',
    legalLastName: '',
    dob: { day: '', month: '', year: '' },
    line1: '',
    line2: '',
    town: '',
    postcode: '',
    documentType: 'passport' as DocType,
  });
  const [doc, setDoc] = useState<File | null>(null);
  const [selfie, setSelfie] = useState<File | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const dateOfBirth = `${d.dob.year.padStart(4, '0')}-${d.dob.month.padStart(2, '0')}-${d.dob.day.padStart(2, '0')}`;
  const details: KycDetails = {
    legalFirstName: d.legalFirstName,
    legalLastName: d.legalLastName,
    dateOfBirth,
    address: { line1: d.line1, line2: d.line2 || undefined, town: d.town, postcode: d.postcode },
    documentType: d.documentType,
  };
  const idx = KYC_STEPS.indexOf(step);

  const validateStep = (): string[] => {
    const full = kycSubmissionSchema().safeParse({
      ...details,
      documentPath: 'kyc/x/document-x',
      selfiePath: 'kyc/x/selfie-x',
    });
    const issues = full.success ? [] : full.error.issues;
    const pick = (prefixes: string[]) =>
      issues.filter((i) => prefixes.includes(String(i.path[0]))).map((i) => i.message);
    if (step === 'details') return pick(['legalFirstName', 'legalLastName', 'dateOfBirth']);
    if (step === 'address') return pick(['address']);
    if (step === 'document') return doc ? [] : ['Add a clear photo of your ID'];
    if (step === 'selfie') return selfie ? [] : ['Take a selfie so we can match it to your ID'];
    return [];
  };

  const next = async (e: FormEvent) => {
    e.preventDefault();
    const problems = validateStep();
    setErrors(problems);
    if (problems.length) return;
    if (step === 'address') setD({ ...d, postcode: normalisePostcode(d.postcode) });
    if (step !== 'review') return setStep(KYC_STEPS[idx + 1]!);
    setBusy(true);
    try {
      await api.submitKyc(
        details,
        { data: doc!, contentType: doc!.type || 'image/jpeg' },
        { data: selfie!, contentType: selfie!.type || 'image/jpeg' },
      );
    } catch (err) {
      setErrors([
        err instanceof WalletError ? err.message : 'We could not send your details. Try again.',
      ]);
    } finally {
      setBusy(false);
    }
  };

  if (status === 'pending' || busy) {
    return (
      <AuthShell title="Checking your identity">
        <div className="stack" role="status" aria-live="polite">
          <span className="spinner spinner-lg" aria-hidden="true" />
          <p>
            This usually takes less than a minute. You can leave this page; we will let you know
            when it is done.
          </p>
        </div>
      </AuthShell>
    );
  }
  if (status === 'manual_review') {
    return (
      <AuthShell title="We need a little longer">
        <div className="stack">
          <p>
            Our team needs to check a few details by hand. This normally takes up to 1 working day.
            We will email you when it is done.
          </p>
          <p className="hint">
            This is a normal part of UK anti-money-laundering checks and does not mean anything is
            wrong.
          </p>
          <Button variant="ghost" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </AuthShell>
    );
  }
  if (status === 'rejected') {
    return (
      <AuthShell title="We could not verify your identity">
        <div className="stack">
          <p>
            The photo of your ID was not clear enough. You can try again with a new photo in good
            light, with all four corners visible.
          </p>
          <Button
            onClick={() => {
              setStarted(true);
              setStep('document');
            }}
          >
            Try again
          </Button>
          <Button variant="ghost" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (!started) {
    return (
      <AuthShell title="Verify your identity">
        <div className="stack">
          <p>
            By law, we need to confirm who you are before you can add money or make payments. It
            takes about 3 minutes.
          </p>
          <p>You will need:</p>
          <ul className="ticks">
            <li>a passport, UK photocard driving licence or biometric residence permit</li>
            <li>your UK home address</li>
            <li>a phone or laptop camera for a quick selfie</li>
          </ul>
          <Button onClick={() => setStarted(true)}>Start</Button>
          {api.mode === 'demo' ? (
            <p className="hint">
              Demo tip: a last name starting “Review” goes to manual review; “Reject” fails the
              check.
            </p>
          ) : null}
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={STEP_TITLES[step]}>
      <p className="step-count">
        Step {idx + 1} of {KYC_STEPS.length}
      </p>
      <div
        className="progress"
        role="progressbar"
        aria-label="Identity check progress"
        aria-valuemin={1}
        aria-valuemax={KYC_STEPS.length}
        aria-valuenow={idx + 1}
      >
        <span style={{ width: `${((idx + 1) / KYC_STEPS.length) * 100}%` }} />
      </div>
      <form className="stack" onSubmit={next} noValidate>
        <ErrorSummary errors={errors} />

        {step === 'details' ? (
          <>
            <Field
              label="First name"
              hint="As shown on your ID"
              autoComplete="given-name"
              value={d.legalFirstName}
              onChange={(e) => setD({ ...d, legalFirstName: e.target.value })}
            />
            <Field
              label="Last name"
              autoComplete="family-name"
              value={d.legalLastName}
              onChange={(e) => setD({ ...d, legalLastName: e.target.value })}
            />
            <fieldset className="date-input">
              <legend>Date of birth</legend>
              <p className="hint">For example, 27 3 1998</p>
              <div className="date-row">
                <Field
                  label="Day"
                  inputMode="numeric"
                  maxLength={2}
                  autoComplete="bday-day"
                  value={d.dob.day}
                  onChange={(e) =>
                    setD({ ...d, dob: { ...d.dob, day: e.target.value.replace(/\D/g, '') } })
                  }
                />
                <Field
                  label="Month"
                  inputMode="numeric"
                  maxLength={2}
                  autoComplete="bday-month"
                  value={d.dob.month}
                  onChange={(e) =>
                    setD({ ...d, dob: { ...d.dob, month: e.target.value.replace(/\D/g, '') } })
                  }
                />
                <Field
                  label="Year"
                  inputMode="numeric"
                  maxLength={4}
                  autoComplete="bday-year"
                  value={d.dob.year}
                  onChange={(e) =>
                    setD({ ...d, dob: { ...d.dob, year: e.target.value.replace(/\D/g, '') } })
                  }
                />
              </div>
            </fieldset>
          </>
        ) : null}

        {step === 'address' ? (
          <>
            <Field
              label="Address line 1"
              autoComplete="address-line1"
              value={d.line1}
              onChange={(e) => setD({ ...d, line1: e.target.value })}
            />
            <Field
              label="Address line 2 (optional)"
              autoComplete="address-line2"
              value={d.line2}
              onChange={(e) => setD({ ...d, line2: e.target.value })}
            />
            <Field
              label="Town or city"
              autoComplete="address-level2"
              value={d.town}
              onChange={(e) => setD({ ...d, town: e.target.value })}
            />
            <Field
              label="Postcode"
              autoComplete="postal-code"
              className="input-short"
              value={d.postcode}
              onChange={(e) => setD({ ...d, postcode: e.target.value.toUpperCase() })}
            />
          </>
        ) : null}

        {step === 'document' ? (
          <>
            <fieldset>
              <legend>Which ID will you use?</legend>
              {(Object.keys(DOCUMENT_LABELS) as DocType[]).map((t) => (
                <div className="radio" key={t}>
                  <input
                    id={`doc-${t}`}
                    type="radio"
                    name="doc"
                    checked={d.documentType === t}
                    onChange={() => setD({ ...d, documentType: t })}
                  />
                  <label htmlFor={`doc-${t}`}>{DOCUMENT_LABELS[t]}</label>
                </div>
              ))}
            </fieldset>
            <UploadField
              label="Photo of your ID"
              hint="Lay it flat in good light with all four corners visible. JPEG, PNG or HEIC, up to 10 MB."
              capture="environment"
              file={doc}
              onFile={setDoc}
            />
          </>
        ) : null}

        {step === 'selfie' ? (
          <UploadField
            label="Selfie"
            hint="Face the camera with nothing covering your face. We compare it with your ID photo."
            capture="user"
            file={selfie}
            onFile={setSelfie}
          />
        ) : null}

        {step === 'review' ? (
          <dl className="summary-list">
            <div>
              <dt>Name</dt>
              <dd>
                {d.legalFirstName} {d.legalLastName}
              </dd>
              <dd>
                <button type="button" className="link" onClick={() => setStep('details')}>
                  Change<span className="visually-hidden"> name</span>
                </button>
              </dd>
            </div>
            <div>
              <dt>Date of birth</dt>
              <dd>
                {new Date(dateOfBirth).toLocaleDateString('en-GB', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </dd>
              <dd>
                <button type="button" className="link" onClick={() => setStep('details')}>
                  Change<span className="visually-hidden"> date of birth</span>
                </button>
              </dd>
            </div>
            <div>
              <dt>Address</dt>
              <dd>{[d.line1, d.line2, d.town, d.postcode].filter(Boolean).join(', ')}</dd>
              <dd>
                <button type="button" className="link" onClick={() => setStep('address')}>
                  Change<span className="visually-hidden"> address</span>
                </button>
              </dd>
            </div>
            <div>
              <dt>ID</dt>
              <dd>
                {DOCUMENT_LABELS[d.documentType]} ({doc?.name})
              </dd>
              <dd>
                <button type="button" className="link" onClick={() => setStep('document')}>
                  Change<span className="visually-hidden"> ID</span>
                </button>
              </dd>
            </div>
          </dl>
        ) : null}

        {step === 'review' ? (
          <p className="hint">
            We share these details with our identity partner only to verify you, and keep them for 5
            years as UK law requires.
          </p>
        ) : null}

        <div className="button-row">
          <Button type="submit">{step === 'review' ? 'Confirm and verify' : 'Continue'}</Button>
          {idx > 0 ? (
            <Button type="button" variant="ghost" onClick={() => setStep(KYC_STEPS[idx - 1]!)}>
              Back
            </Button>
          ) : null}
        </div>
      </form>
    </AuthShell>
  );
}

function UploadField({
  label,
  hint,
  capture,
  file,
  onFile,
}: {
  label: string;
  hint: string;
  capture: 'user' | 'environment';
  file: File | null;
  onFile: (f: File | null) => void;
}) {
  const id = label.replace(/\W/g, '-').toLowerCase();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <p className="hint" id={`${id}-hint`}>
        {hint}
      </p>
      <label className="upload" htmlFor={id}>
        <Icon name={file ? 'check' : 'plus'} />
        <span>
          {file ? `${file.name} added. Choose a different photo` : 'Take or choose a photo'}
        </span>
      </label>
      <input
        id={id}
        className="visually-hidden"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic"
        capture={capture}
        aria-describedby={`${id}-hint`}
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          onFile(f && f.size <= 10 * 1024 * 1024 ? f : null);
        }}
      />
    </div>
  );
}
