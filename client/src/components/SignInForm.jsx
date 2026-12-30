import { useEffect, useState } from 'react';
import { api } from '../api.js';
import DemoLogin from './DemoLogin.jsx';
import Icon from './Icon.jsx';

// Sign in and sign up in one form. `form` lets the page move the cursor into it.
export default function SignInForm({ register, setRegister, form, onSignedIn }) {
  const [visible, setVisible] = useState(false); // the password is shown
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => setError(''), [register]); // an old message does not belong to the other form

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const body = Object.fromEntries(new FormData(e.target));
    try {
      onSignedIn(await api(`/auth/${register ? 'register' : 'login'}`, { method: 'POST', body }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <section className="login-form" aria-label="Sign in or create an account">
      <h2>{register ? 'Create an account' : 'Welcome back'}</h2>
      <p className="muted">{register ? 'Sign up as a customer to send us your first ticket.' : 'Sign in to see your tickets and reply to messages.'}</p>
      <form ref={form} onSubmit={submit}>
        {register && <label>Your name<input name="name" autoComplete="name" required minLength={2} maxLength={60} /></label>}
        <label>Your email<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required /></label>
        <label>{register ? 'Create password' : 'Password'}
          <span className="password">
            <input name="password" type={visible ? 'text' : 'password'} autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 8 : 1} maxLength={72} />
            <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}><Icon name="eye" size={18} />{visible ? 'Hide' : 'Show'}</button>
          </span>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
      </form>
      <p className="login-switch muted">
        {register ? 'Already have an account?' : 'New customer?'}{' '}
        <button className="link" onClick={() => setRegister(!register)}>{register ? 'Sign in' : 'Create an account'}</button>
      </p>
      <DemoLogin onSignedIn={onSignedIn} />
    </section>
  );
}
