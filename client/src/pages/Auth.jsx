import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { api } from '../lib';
import { useApp } from '../context';
import { ErrorState, Field, StudyIllustration } from '../components/UI';

function PasswordField({ label, name = 'password', value, onChange, newPassword = false }) {
  const [show, setShow] = useState(false);
  return <Field label={label} hint={newPassword ? 'At least 8 characters, up to 72 UTF-8 bytes.' : undefined}>
    <div className="password-input">
      <input name={name} type={show ? 'text' : 'password'} value={value} onChange={event => onChange(event.target.value)}
        autoComplete={newPassword ? 'new-password' : 'current-password'} required minLength={newPassword ? 8 : undefined} maxLength={72} />
      <button type="button" aria-label={`${show ? 'Hide' : 'Show'} ${label.toLowerCase()}`} aria-pressed={show} onClick={() => setShow(!show)}>
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  </Field>;
}

const copy = {
  signin: ['Sign In', 'Use the admission number on your student record.'],
  register: ['Create Password', 'Enter your admission number to get started.'],
  forgot: ['Forgot password', 'Ask the administration for a one-time password reset link.'],
  admin: ['Admin sign in', 'Use your administrator email and password.'],
  reset: ['Set a new password', 'Choose the password you want to use for your next sign-in.'],
};

export default function Auth({ reset = false }) {
  const [params] = useSearchParams();
  const selected = params.get('mode');
  const mode = reset ? 'reset' : ['register', 'forgot', 'admin'].includes(selected) ? selected : 'signin';
  return <AuthForm key={mode} mode={mode} />;
}

function AuthForm({ mode }) {
  const { user, authenticate } = useApp();
  const navigate = useNavigate(), location = useLocation();
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [checked, setChecked] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const token = location.hash.slice(1);
  const validResetLink = /^[A-Za-z0-9_-]{43}$/.test(token);
  const isAdmin = mode === 'admin';
  const isReset = mode === 'reset';
  const isRegister = mode === 'register';
  const isForgot = mode === 'forgot';
  const creating = isReset || (isRegister && checked);
  const showPassword = creating || mode === 'signin' || isAdmin;
  const [title, description] = copy[mode];

  if (user && !isReset) return <Navigate to="/" replace />;

  async function submit(event) {
    event.preventDefault();
    // Read the submitted fields so browser autofill is included even when it
    // does not dispatch a React change event.
    const fields = new FormData(event.currentTarget);
    const enteredIdentity = String(fields.get('identity') ?? '');
    const enteredPassword = String(fields.get('password') ?? '');
    const enteredConfirmation = String(fields.get('confirmPassword') ?? '');
    setError(null);
    if (creating && enteredPassword !== enteredConfirmation) {
      setError(new Error('Passwords must match.'));
      return;
    }
    setBusy(true);
    try {
      if (isForgot) {
        const result = await api('/auth/password/request', { method: 'POST', body: { admissionNo: enteredIdentity } });
        setNotice(result.message);
        return;
      }
      if (isRegister && !checked) {
        await api('/auth/registration/check', { method: 'POST', body: { admissionNo: enteredIdentity } });
        setIdentity(enteredIdentity);
        setChecked(true);
        return;
      }
      const credentials = { password: enteredPassword, confirmPassword: enteredConfirmation };
      const session = isReset ? await api('/auth/password/reset', { method: 'POST', body: { token, ...credentials } })
        : isRegister ? await api('/auth/registration/complete', { method: 'POST', body: { admissionNo: enteredIdentity, ...credentials } })
          : await api('/auth/login', { method: 'POST', body: isAdmin ? { email: enteredIdentity, password: enteredPassword } : { admissionNo: enteredIdentity, password: enteredPassword } });
      authenticate(session);
      navigate(location.state?.from || '/', { replace: true });
    } catch (error) { setError(error); }
    finally { setBusy(false); }
  }

  return <div className="auth-grid animate-in">
    <section className="auth-story">
      <span className="eyebrow">A LITTLE PRACTICE. A LOT OF POSSIBILITY.</span>
      <h1>Your next chapter<br />starts with you.</h1>
      <p>From the first “I’ll try” to the final “I’m ready”.<br />We’re here for every step.</p>
      <StudyIllustration />
      <div className="auth-benefits">{['Practice with purpose, at your own pace', 'Understand the why behind every answer', 'See your confidence grow, day by day'].map(text => <p key={text}><Check size={17} />{text}</p>)}</div>
    </section>
    <section className="card auth-form">
      <span className="tiny-pill sage"><ShieldCheck size={14} /> APTIPREP ACCOUNT</span>
      <h2>{title}</h2><p className="muted">{creating && isRegister ? 'Admission number confirmed. Choose your password.' : description}</p>
      {error && <ErrorState error={error} />}
      {notice && <p className="info-note" role="status">{notice}</p>}
      {isReset && !validResetLink ? <ErrorState error={new Error('This reset link is incomplete. Ask the administration for a new link.')} />
        : !notice && <form onSubmit={submit} className="form-stack">
          <fieldset className="form-stack" disabled={busy}>
            {!isReset && <Field label={isAdmin ? 'Email address' : 'Admission Number'}>
              <input name="identity" type={isAdmin ? 'email' : 'text'} value={identity} onChange={event => setIdentity(event.target.value)}
                readOnly={creating} autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={isAdmin ? 254 : 64} />
            </Field>}
            {creating && isRegister && <button type="button" className="text-button" onClick={() => { setChecked(false); setPassword(''); setConfirmation(''); setError(null); }}>Use a different admission number</button>}
            {showPassword && <PasswordField label={creating ? 'Create Password' : 'Password'} value={password} onChange={setPassword} newPassword={creating} />}
            {creating && <PasswordField label="Confirm Password" name="confirmPassword" value={confirmation} onChange={setConfirmation} newPassword />}
            <button className="button w-full">{busy ? 'Please wait…' : creating ? 'Save password' : isRegister ? 'Check admission number' : isForgot ? 'Request password reset' : 'Sign In'}<ArrowRight size={16} /></button>
          </fieldset>
        </form>}
      <nav className="auth-switch flex flex-wrap gap-x-4 gap-y-2" aria-label="Sign-in options">
        {mode !== 'signin' && <Link to="/login" state={location.state}>Sign In</Link>}
        {mode === 'signin' && <>
          <Link to="/login?mode=register" state={location.state}>First time? Create Password</Link>
          <Link to="/login?mode=forgot" state={location.state}>Forgot password</Link>
          <Link to="/login?mode=admin" state={location.state}>Admin sign in</Link>
        </>}
      </nav>
    </section>
  </div>;
}
