import { useRef, useState } from 'react';
import { api } from '../api.js';
import { useSettings } from '../i18n.jsx';
import { useLoad, Load, Panel, Empty, Pill, Form } from '../components/ui.jsx';

export function Manage() {
  const { t } = useSettings();
  const users = useLoad('/admin/users');
  const departments = useLoad('/departments').data || [];
  const send = path => async v => { await api(path, v); users.reload(); };
  return (
    <>
      <h1>{t('Manage')}</h1>
      <datalist id="eduflo-depts">{departments.map(d => <option key={d} value={d} />)}</datalist>
      <div className="grid">
        <Panel title="Add a teacher"><Form submit="Add teacher" onSubmit={v => send('/admin/users')({ ...v, role: 'teacher' })}
          fields={[['login_id', 'Staff ID'], ['name', 'Name'], ['department', 'Department', 'text', { list: 'eduflo-depts' }], ['years', 'Years they approve, e.g. 1,2', 'text', { optional: true }], ['password', 'First password', 'password', { minLength: 8 }]]} /></Panel>
        <Panel title="Add a parent"><Form submit="Add parent" onSubmit={v => send('/admin/users')({ ...v, role: 'parent' })}
          fields={[['login_id', 'Parent ID'], ['name', 'Name'], ['child', "Child's registration number"], ['password', 'First password', 'password', { minLength: 8 }]]} /></Panel>
        <Panel title="Add a gate desk login"><Form submit="Add gate login" onSubmit={v => send('/admin/users')({ ...v, role: 'gate' })}
          fields={[['login_id', 'Login ID'], ['name', 'Desk name'], ['password', 'Password', 'password', { minLength: 8 }]]} /></Panel>
        <Panel title="Reset a password"><Form submit="Reset password" done="Password reset." onSubmit={send('/admin/password')}
          fields={[['login_id', 'Registration number or ID'], ['password', 'New password', 'password', { minLength: 8 }]]} /></Panel>
        <Panel title="Add a subject"><Form submit="Add subject" onSubmit={send('/admin/subjects')}
          fields={[['code', 'Code'], ['name', 'Name'], ['department', 'Department', 'text', { list: 'eduflo-depts' }], ['semester', 'Semester', 'number', { min: 1, max: 8 }], ['credits', 'Credits', 'number', { min: 1, max: 6 }], ['teacher_id', "Teacher's staff ID"]]} /></Panel>
        <Panel title="Add a class to the timetable"><Form submit="Add class" onSubmit={send('/admin/timetable')}
          fields={[['code', 'Subject code'], ['weekday', 'Day', 'select', { options: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => [i + 1, d]) }], ['start_time', 'Start time', 'time'], ['room', 'Room']]} /></Panel>
        <Panel title="Schedule an exam"><Form submit="Add exam" onSubmit={send('/admin/exams')}
          fields={[['code', 'Subject code'], ['name', 'Exam name'], ['date', 'Date', 'date']]} /></Panel>
      </div>
      <Panel title="Accounts">
        <Load of={users}>{list => <div className="table"><table><thead><tr><th>ID</th><th>Name</th><th>Role</th><th>Details</th></tr></thead>
          <tbody>{list.map(u => <tr key={u.id}><td>{u.login_id}</td><td>{u.name}</td><td><Pill>{u.role}</Pill></td>
            <td>{u.role === 'student' ? `${u.department}, year ${u.year}, ${u.status}` : u.role === 'teacher' ? `${u.department}, approves years ${u.years.join(', ') || 'none'}` : u.role === 'parent' ? `Child: ${u.children.join(', ')}` : ''}</td></tr>)}</tbody></table></div>}</Load>
      </Panel>
    </>
  );
}

export function Gate() {
  const { t } = useSettings();
  const [reg, setReg] = useState('');
  const [log, setLog] = useState([]);
  const [error, setError] = useState('');
  const input = useRef(null);
  async function record(e) {
    e.preventDefault();
    if (!reg.trim()) return;
    try { const r = await api('/gate', { registration_number: reg.trim() }); setLog(l => [{ ...r, key: Date.now() }, ...l].slice(0, 20)); setError(''); }
    catch (err) { setError(err.message); }
    setReg(''); input.current.focus();
  }
  return (
    <>
      <h1>{t('Gate desk')}</h1>
      <Panel title="Scan an ID card or type the number">
        <form className="row" onSubmit={record}>
          <input ref={input} autoFocus value={reg} onChange={e => setReg(e.target.value)} placeholder="Registration number" aria-label="Registration number" />
          <button className="btn">Record</button>
        </form>
        <p className="muted">The first scan of the day counts as entry, the next as exit, and so on.</p>
        {error && <p className="msg bad" role="alert">{error}</p>}
      </Panel>
      <Panel title="Recorded now">
        {!log.length ? <Empty>Scans appear here.</Empty> : <ul className="list">{log.map(r => <li key={r.key}><Pill tone={r.direction === 'IN' ? 'good' : 'warn'}>{r.direction}</Pill><span><strong>{r.name}</strong><small>{r.login_id}, {r.department}, year {r.year}{r.gatepass ? ', has an approved gate pass today' : ''}</small></span><span className="right">{r.time}</span></li>)}</ul>}
      </Panel>
    </>
  );
}
