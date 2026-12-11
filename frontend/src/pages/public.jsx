import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, token } from '../api.js';
import { Brand } from '../components/Layout.jsx';
import Rings from '../components/Rings.jsx';
import { Form, Load, useLoad } from '../components/ui.jsx';
import { useSettings, Toggles } from '../i18n.jsx';

export function Landing() {
  const { t } = useSettings();
  const [att, setAtt] = useState(68);
  const total = 60, present = Math.round((att / 100) * total);
  const need = Math.max(0, 3 * total - 4 * present);
  const miss = need ? 0 : Math.floor((4 * present - 3 * total) / 3);
  const score = Math.round(att * 0.4 + 76 * 0.4 + 60 * 0.2);
  return (
    <div className="landing">
      <nav><Brand /><span className="grow" /><Toggles /><Link className="btn ghost" to="/login">{t('Sign in')}</Link></nav>
      <header className="hero">
        <div>
          <h1>{t('See where you stand and what to do next.')}</h1>
          <p>EduFlo brings attendance, internal marks and campus activities together, then turns them into clear next steps for students, teachers and parents.</p>
          <div className="row">
            <Link className="btn sun" to="/register">{t('Create account')}</Link>
            <Link className="btn ghost" to="/login">{t('Sign in')}</Link>
          </div>
        </div>
        <div className="demo">
          <Rings score={score} parts={{ attendance: att, marks: 76, activities: 60 }} />
          <label>Try it: move your attendance
            <input type="range" min="40" max="100" value={att} onChange={e => setAtt(Number(e.target.value))} />
          </label>
          <p aria-live="polite">{need ? `Attend the next ${need} classes to reach 75%.` : miss ? `You are safe. You can miss ${miss} classes.` : 'You are right on the line. Do not miss the next class.'}</p>
          <small>Example with 60 classes held.</small>
        </div>
      </header>
      <div className="roles">
        <article><h2>Students</h2><p>Month-wise attendance, internal and semester marks, marksheet download, complaints, gate record, study plan and a resume built from your activities.</p></article>
        <article><h2>Teachers</h2><p>Mark attendance by list or rotating QR code, upload and publish marks, approve new accounts and spot students who need help.</p></article>
        <article><h2>Parents</h2><p>Follow your child's attendance, marks and activities, get alerts and ask for a meeting with the mentor.</p></article>
      </div>
    </div>
  );
}

const Card = ({ title, children }) => (
  <div className="auth"><nav><Link to="/"><Brand /></Link><span className="grow" /><Toggles /></nav><div className="authbox"><h1>{title}</h1>{children}</div></div>
);

export function Login({ onLogin }) {
  const { t } = useSettings();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  return (
    <Card title={t('Sign in')}>
      <Form submit={t('Sign in')} done="Signed in." fields={[['login_id', t('Registration number or staff ID'), 'text', { autoComplete: 'username' }], ['password', t('Password'), 'password', { autoComplete: 'current-password' }]]}
        onSubmit={async v => {
          const r = await api('/auth/login', v);
          token.set(r.token); onLogin(r.user);
          navigate(next?.startsWith('/checkin') ? next : '/app');
        }} />
      <p>New student? <Link to="/register">{t('Create account')}</Link></p>
    </Card>
  );
}

export function Register() {
  const { t } = useSettings();
  const departments = useLoad('/departments');
  const [year, setYear] = useState(1);
  return (
    <Card title={t('Create account')}>
      <p className="muted">For students. Your teacher approves the account before you can sign in. Teachers and parents get their ID from the office.</p>
      <p className="muted">A linked parent can see your attendance, marks, assignments, activities, campus entry and exit times, leave requests and mentor notes. Parents cannot see your complaints or forum posts.</p>
      <Load of={departments}>{list => !list.length ? <p className="msg bad">No departments are set up yet. Ask the admin to add teachers or subjects first.</p> : (
        <Form submit={t('Create account')} onSubmit={async v => { const r = await api('/auth/register', v); setYear(1); return r; }} fields={[
          ['registration_number', 'Registration number'], ['name', 'Full name'],
          ['department', 'Department', 'select', { options: list }],
          ['year', 'Year', 'select', { options: [1, 2, 3, 4], onChange: e => setYear(Number(e.target.value)) }],
          ['semester', 'Semester', 'select', { options: [year * 2 - 1, year * 2] }],
          ['phone', 'Phone', 'tel', { optional: true }], ['email', 'Email', 'email', { optional: true }],
          ['password', 'Password (8 or more characters)', 'password', { minLength: 8, autoComplete: 'new-password' }],
        ]} />
      )}</Load>
      <p>Already approved? <Link to="/login">{t('Sign in')}</Link></p>
    </Card>
  );
}

// Opened by scanning the teacher's QR code with the phone camera
export function CheckIn() {
  const [params] = useSearchParams();
  const [msg, setMsg] = useState('Marking your attendance…');
  useEffect(() => {
    api('/checkin', { session_id: params.get('s'), code: params.get('c') })
      .then(r => setMsg(`You are marked present for ${r.subject}.`))
      .catch(e => setMsg(e.message));
  }, [params]);
  return <Card title="Class check-in"><p role="status">{msg}</p><Link className="btn" to="/app">Open EduFlo</Link></Card>;
}
