import { useId, useState } from 'react';
import { nationalPhoneDigits, romanianNationalPhone, romanianPhoneError } from '../../romanian-phone';

export function RomanianPhoneField({ value, onChange, readOnly = false, name = 'phone' }: {
  value: string; onChange?: (nationalDigits: string) => void; readOnly?: boolean; name?: string;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const [touched, setTouched] = useState(false);
  const digits = nationalPhoneDigits(value);
  const invalid = !romanianNationalPhone.test(digits);
  const showError = !readOnly && touched && invalid;

  return <label className="field" htmlFor={id}>
    <span>Telefon</span>
    <span className={`ro-phone-control${showError ? ' invalid' : ''}`}>
      <span className="ro-phone-prefix" aria-hidden="true">🇷🇴 +40</span>
      <input id={id} aria-label="Telefon" aria-invalid={showError} aria-describedby={showError ? errorId : undefined}
        name={name} value={digits} onChange={event => onChange?.(nationalPhoneDigits(event.target.value))}
        onPaste={event => {
          event.preventDefault();
          onChange?.(nationalPhoneDigits(event.clipboardData.getData('text')));
        }}
        onBlur={() => setTouched(true)} onInvalid={() => setTouched(true)}
        autoComplete="tel-national" inputMode="numeric" type="text" placeholder="7XX XXX XXX"
        maxLength={9} pattern="[237][0-9]{8}" title={romanianPhoneError} readOnly={readOnly} required />
    </span>
    {showError && <span id={errorId} className="ro-phone-error">{romanianPhoneError}</span>}
  </label>;
}
