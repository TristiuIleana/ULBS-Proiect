import { useState, type FormEvent } from 'react';
import { post } from '../../booking-api';
import { errorMessage } from '../../components/public/BookingControls';
import { PasswordInput } from '../../components/common/PasswordInput';

export function ClientPasswordResetPage() {
  const token = new URLSearchParams(location.search).get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [complete, setComplete] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!token) {
      setError('Linkul de resetare este invalid sau a expirat. Solicită unul nou.');
      return;
    }
    if (password !== confirmation) {
      setError('Parolele nu coincid.');
      return;
    }
    setPending(true);
    try {
      await post('/api/client/reset-password', { token, newPassword: password });
      setComplete(true);
    } catch (failure) {
      setError(errorMessage(failure, 'Linkul de resetare este invalid sau a expirat. Solicită unul nou.'));
    } finally {
      setPending(false);
    }
  }

  return <main className="access-page"><section className="card auth-card" aria-labelledby="password-reset-title">
    <header className="account-title"><h1 id="password-reset-title">Resetare parolă</h1><p>Beauty Studio</p></header>
    {complete ? <div className="auth-form">
      <p className="waitlist-success" role="status">Parola a fost resetată. Te poți autentifica folosind noua parolă.</p>
      <a className="primary-button" href="/cont">Mergi la autentificare</a>
    </div> : <form className="auth-form" onSubmit={event => void submit(event)}>
      <p>Alege o parolă nouă pentru contul tău.</p>
      <PasswordInput label="Parolă nouă" value={password} onChange={event => setPassword(event.target.value)}
        autoComplete="new-password" minLength={8} maxLength={128} required disabled={pending || !token} />
      <PasswordInput label="Confirmă parola" value={confirmation} onChange={event => setConfirmation(event.target.value)}
        autoComplete="new-password" minLength={8} maxLength={128} required disabled={pending || !token} />
      {error && <p className="feedback error" role="alert">{error}</p>}
      <button className="primary-button" type="submit" disabled={pending || !token}>
        {pending ? 'Se salvează…' : 'Resetează parola'}
      </button>
      {!token && <p className="feedback error" role="alert">Linkul de resetare este invalid sau a expirat. Solicită unul nou din pagina de autentificare.</p>}
    </form>}
    <a className="text-link" href="/cont">Înapoi la autentificare</a>
  </section></main>;
}
