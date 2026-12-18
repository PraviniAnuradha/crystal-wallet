import { LOCK_POLICY } from '@crystal/core';
import { useId } from 'react';

/** One accessible input for a 6-digit passcode, shown as dots. */
export function PasscodeInput({
  label,
  value,
  onChange,
  onComplete,
  error,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  error?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <div className={`field passcode ${error ? 'field-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {error ? (
        <p id={`${id}-err`} className="error-text">
          {error}
        </p>
      ) : null}
      <div className="passcode-box">
        <input
          id={id}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          pattern="[0-9]*"
          maxLength={LOCK_POLICY.passcodeLength}
          value={value}
          autoFocus={autoFocus}
          aria-describedby={error ? `${id}-err` : undefined}
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, LOCK_POLICY.passcodeLength);
            onChange(v);
            if (v.length === LOCK_POLICY.passcodeLength) onComplete?.(v);
          }}
        />
        <div className="passcode-dots" aria-hidden="true">
          {Array.from({ length: LOCK_POLICY.passcodeLength }, (_, i) => (
            <span key={i} className={i < value.length ? 'filled' : ''} />
          ))}
        </div>
      </div>
    </div>
  );
}
