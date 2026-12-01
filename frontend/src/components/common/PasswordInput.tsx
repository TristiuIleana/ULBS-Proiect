import { useState, type InputHTMLAttributes } from 'react';

type PasswordInputProps = InputHTMLAttributes<HTMLInputElement> & { label: string };

export function PasswordInput({ label, ...inputProps }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  return <label className="field">{label}
    <span className="password-input-wrap">
      <input {...inputProps} type={visible ? 'text' : 'password'} />
      <button type="button" className="password-visibility-toggle" aria-label={visible ? 'Ascunde parola' : 'Arată parola'}
        aria-pressed={visible} disabled={inputProps.disabled} onClick={() => setVisible(value => !value)}>
        {visible
          ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8" />
            <path d="M9.9 5.2A11.5 11.5 0 0112 5c5.5 0 9 7 9 7a14 14 0 01-3 3.8M6.2 6.2C3.9 7.7 2 12 2 12s3.5 7 10 7a10.5 10.5 0 004.1-.8" />
          </svg>
          : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
          </svg>}
      </button>
    </span>
  </label>;
}
