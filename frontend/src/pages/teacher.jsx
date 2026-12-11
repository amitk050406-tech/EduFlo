import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { api } from '../api.js';
import { useSettings } from '../i18n.jsx';
import { useLoad, Load, Panel, Empty, Pill, Meter, Form, Action, niceDate, todayStr } from '../components/ui.jsx';
import Rings from '../components/Rings.jsx';

function useSubject(disabled = false) {
  const subjects = useLoad('/teacher/subjects');
  const [chosen, setId] = useState('');
  const id = chosen || subjects.data?.[0]?.id || '';
  const picker = (
    <select aria-label="Subject" value={id} disabled={disabled || !subjects.data?.length} onChange={e => setId(Number(e.target.value))}>
      {(subjects.data || []).map(s => <option key={s.id} value={s.id}>{s.name} (sem {s.semester})</option>)}
    </select>
  );
  return { id, picker, subjects: subjects.data || [], state: subjects };
}

export function Overview({ user }) {
  const { t } = useSettings();
  const pending = useLoad('/teacher/pending');
  const decide = async (id, approve) => { await api(`/teacher/pending/${id}`, { approve }); pending.reload(); };
  return (
    <>
      <h1>Hello, {user.name}</h1>
      <Panel title={t('Approvals')}>
        <p className="muted">New student accounts for your department and years. Check the registration number against your class list.</p>
        <Load of={pending}>{list => !list.length ? <Empty>No accounts are waiting.</Empty> : (
          [...new Set(list.map(s => `${s.department}, year ${s.year}`))].map(group => (
            <div key={group}>
              <h3>{group}</h3>
              <ul className="list">{list.filter(s => `${s.department}, year ${s.year}` === group).map(s => (
                <li key={s.id}><span><strong>{s.name}</strong><small>{s.login_id}, semester {s.semester}{s.phone ? `, ${s.phone}` : ''}</small></span>
                  <span className="right row"><Action run={() => decide(s.id, true)}>Approve</Action><Action className="btn small ghost" run={() => decide(s.id, false)}>Reject</Action></span></li>
              ))}</ul>
            </div>
          ))
        )}</Load>
      </Panel>
    </>
  );
}

export function TakeAttendance() {
  const { t } = useSettings();
  const [session, setSession] = useState(null);
  const { id, picker, state: subjectsState } = useSubject(!!session);
  const [date, setDate] = useState(todayStr());
  const list = useLoad(id && `/teacher/attendance?subject_id=${id}&date=${date}`);
  const [status, setStatus] = useState({});
  const [msg, setMsg] = useState('');
  useEffect(() => { setStatus(Object.fromEntries((list.data || []).map(s => [s.id, s.status || 'P']))); }, [list.data]);
  useEffect(() => setMsg(''), [id, date]);
  return (
    <>
      <h1>{t('Attendance')}</h1>
      <Load of={subjectsState}>{subs => !subs.length ? <Empty>No subjects are assigned to you yet.</Empty> : (
        <>
          <div className="row toolbar">{picker}<input type="date" aria-label="Date" value={date} max={todayStr()} disabled={!!session} onChange={e => e.target.value && setDate(e.target.value)} /></div>
          {session
            ? <QrSession id={session} done={() => { setSession(null); list.reload(); }} />
            : <p><Action className="btn sun" run={async () => setSession((await api('/teacher/qr', { subject_id: id })).id)}>Start QR attendance for today</Action></p>}
          <Panel title="Class list">
            <Load of={list}>{students => !students.length ? <Empty>No approved students in this class.</Empty> : (
              <>
                <ul className="list">{students.map(s => (
                  <li key={s.id}><span><strong>{s.name}</strong><small>{s.login_id}{s.status ? '' : ', not marked yet'}</small></span>
                    <span className="right seg">{['P', 'A'].map(v => <button key={v} aria-pressed={status[s.id] === v} className={v} onClick={() => setStatus({ ...status, [s.id]: v })}>{v === 'P' ? 'Present' : 'Absent'}</button>)}</span></li>
                ))}</ul>
                <div className="row">
                  <Action className="btn" run={async () => {
                    await api('/teacher/attendance', { subject_id: id, date, records: students.map(s => ({ student_id: s.id, status: status[s.id] || 'P' })) });
                    setMsg('Attendance saved.'); list.reload();
                  }}>Save attendance</Action>
                  {msg && <span className="msg good" role="status">{msg}</span>}
                </div>
              </>
            )}</Load>
          </Panel>
        </>
      )}</Load>
    </>
  );
}

function QrSession({ id, done }) {
  const [info, setInfo] = useState(null);
  const canvas = useRef(null);
  useEffect(() => {
    const poll = () => api(`/teacher/qr/${id}`).then(setInfo).catch(() => {});
    poll();
    const timer = setInterval(poll, 2000);
    return () => clearInterval(timer);
  }, [id]);
  useEffect(() => {
    if (info?.code && canvas.current) QRCode.toCanvas(canvas.current, `${location.origin}/checkin?s=${id}&c=${info.code}`, { width: 260, margin: 2 });
  }, [info?.code, id]);
  return (
    <Panel title="QR attendance" tone="alert">
      {!info ? <p>Starting…</p> : (
        <div className="qr">
          {info.open ? (
            <div><canvas ref={canvas} /><b className="code">{info.code}</b><small>New code in {info.secondsLeft}s</small></div>
          ) : <p>The time limit has passed. Close the session to mark the rest absent.</p>}
          <div>
            <h3>{info.present.length} of {info.total} present</h3>
            <ul className="list">{info.present.map(p => <li key={p.login_id}>{p.name}<span className="right">{p.login_id}</span></li>)}</ul>
            <Action run={async () => { if (confirm('Close and mark everyone else absent?')) { await api(`/teacher/qr/${id}/close`, {}); done(); } }}>Close session</Action>
          </div>
        </div>
      )}
    </Panel>
  );
}

export function EnterMarks() {
  const { t } = useSettings();
  const { id, picker, state: subjectsState } = useSubject();
  const [exam, setExam] = useState('I1');
  const data = useLoad(id && `/teacher/marks?subject_id=${id}&exam=${exam}`);
  const [scores, setScores] = useState({});
  const [msg, setMsg] = useState(null);
  useEffect(() => { setScores(Object.fromEntries((data.data?.students || []).map(s => [s.login_id, s.score ?? '']))); }, [data.data]);
  useEffect(() => setMsg(null), [id, exam]);

  const save = async publish => {
    const records = Object.entries(scores).filter(([, v]) => v !== '').map(([registration_number, score]) => ({ registration_number, score }));
    try {
      const r = await api('/teacher/marks', { subject_id: id, exam, publish, records });
      setMsg({ ok: true, text: `${publish ? 'Published' : 'Saved'}. ${r.changed} record(s) changed.` });
      data.reload();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  };

  async function importCsv(e) {
    const file = e.target.files[0];
    if (!file) return;
    const next = { ...scores };
    let count = 0;
    for (const line of (await file.text()).split(/\r?\n/)) {
      const [reg, score] = line.split(/[,;\t]/).map(x => x?.trim().replaceAll('"', ''));
      const key = Object.keys(next).find(k => k.toUpperCase() === reg?.toUpperCase());
      if (key && score !== '' && !Number.isNaN(Number(score))) { next[key] = score; count++; }
    }
    setScores(next);
    setMsg({ ok: count > 0, text: count ? `Filled ${count} rows from the file. Check them, then save.` : 'No matching registration numbers found in the file.' });
    e.target.value = '';
  }

  return (
    <>
      <h1>{t('Marks')}</h1>
      <Load of={subjectsState}>{subs => !subs.length ? <Empty>No subjects are assigned to you yet.</Empty> : (
        <>
          <div className="row toolbar">{picker}
            <select aria-label="Exam" value={exam} onChange={e => setExam(e.target.value)}>
              {[['I1', 'Internal 1'], ['I2', 'Internal 2'], ['I3', 'Internal 3'], ['SEM', 'Semester exam']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <Load of={data}>{d => (
            <>
              <Panel title={`Marks out of ${d.max}`} action={<label className="btn small ghost">Upload CSV<input type="file" accept=".csv,.txt" onChange={importCsv} hidden /></label>}>
                <p className="muted">CSV columns: registration number, marks. In Excel, choose Save As and pick CSV. Drafts are hidden from students until you publish. Once published, edits show immediately.</p>
                <ul className="list">{d.students.map(s => (
                  <li key={s.id}><span><strong>{s.name}</strong><small>{s.login_id}</small></span>
                    <span className="right row">{s.score != null && <Pill tone={s.published ? 'good' : 'warn'}>{s.published ? 'Published' : 'Draft'}</Pill>}
                      <input className="score-in" type="number" min="0" max={d.max} step="0.5" aria-label={`Marks for ${s.name}`} value={scores[s.login_id] ?? ''} onChange={e => setScores({ ...scores, [s.login_id]: e.target.value })} /></span></li>
                ))}</ul>
                <div className="row"><button className="btn ghost" onClick={() => save(false)}>Save draft</button><button className="btn" onClick={() => save(true)}>Publish marks</button>
                  {msg && <span role="status" className={`msg ${msg.ok ? 'good' : 'bad'}`}>{msg.text}</span>}</div>
              </Panel>
              <Panel title="Change history">
                {!d.history.length ? <Empty>No changes recorded.</Empty> : <ul className="list">{d.history.map((h, i) => <li key={i}><span>{h.login_id}: {h.old_score ?? 'new'} to {h.new_score}<small>{h.changed_by}, {niceDate(h.changed_at)}</small></span></li>)}</ul>}
              </Panel>
            </>
          )}</Load>
        </>
      )}</Load>
    </>
  );
}

export function Students() {
  const { t } = useSettings();
  const data = useLoad('/teacher/students');
  const [q, setQ] = useState('');
  const [risk, setRisk] = useState(false);
  const [open, setOpen] = useState(null);
  if (open) return <StudentDetail student={open} back={() => setOpen(null)} />;
  return (
    <>
      <h1>{t('Students')}</h1>
      <div className="row toolbar">
        <input type="search" placeholder="Search name, number or department" aria-label="Search students" value={q} onChange={e => setQ(e.target.value)} />
        <label className="check"><input type="checkbox" checked={risk} onChange={e => setRisk(e.target.checked)} />Needs help only</label>
      </div>
      <Panel>
        <Load of={data}>{list => {
          const shown = list.filter(s => `${s.name} ${s.login_id} ${s.department}`.toLowerCase().includes(q.toLowerCase()) && (!risk || s.reasons.length));
          return !shown.length ? <Empty>No students match.</Empty> : (
            <div className="table"><table>
              <thead><tr><th>Student</th><th>Class</th><th>Growth</th><th className="w30">Attendance</th><th>Needs help with</th></tr></thead>
              <tbody>{shown.map(s => (
                <tr key={s.id}><td><button className="link" onClick={() => setOpen(s)}>{s.name}</button><small>{s.login_id}</small></td>
                  <td>{s.department}, year {s.year}</td><td>{s.score}</td>
                  <td>{s.attendance == null ? '-' : <><Meter value={s.attendance} min={75} /> {s.attendance}%</>}</td>
                  <td>{s.reasons.map(r => <Pill key={r} tone="bad">{r}</Pill>)}</td></tr>
              ))}</tbody>
            </table></div>
          );
        }}</Load>
      </Panel>
    </>
  );
}

function StudentDetail({ student: s, back }) {
  const growth = useLoad(`/students/${s.id}/growth`);
  const marks = useLoad(`/teacher/students/${s.id}/marks-drafts`);
  const gate = useLoad(`/students/${s.id}/gate`);
  const activities = useLoad(`/students/${s.id}/activities`);
  const mentor = useLoad(`/students/${s.id}/mentor`);
  return (
    <>
      <button className="link" onClick={back}>Back to all students</button>
      <h1>{s.name}</h1>
      <p className="muted">{[s.login_id, `${s.department}, year ${s.year}, semester ${s.semester}`, s.phone, s.email].filter(Boolean).join(' | ')}</p>
      <div className="split">
        <Panel title="Growth" tone="deep"><Load of={growth}>{g => <Rings score={g.score} parts={g.parts} />}</Load></Panel>
        <Panel title="Gate record">
          <Load of={gate}>{x => <><p>This month: {x.month.in} entries, {x.month.out} exits.</p><ul className="list">{x.recent.slice(0, 5).map((r, i) => <li key={i}>{r.direction}<span className="right">{niceDate(r.date)}, {r.time}</span></li>)}</ul></>}</Load>
        </Panel>
      </div>
      <Panel title="Current marks (drafts included)">
        <Load of={marks}>{r => <div className="table"><table><thead><tr><th>Subject</th><th>I1</th><th>I2</th><th>I3</th><th>Semester</th></tr></thead>
          <tbody>{r.subjects.map(x => <tr key={x.id}><td>{x.name}</td>{['I1', 'I2', 'I3', 'SEM'].map(k => <td key={k}>{x[k] ?? '-'}</td>)}</tr>)}</tbody></table></div>}</Load>
      </Panel>
      <Panel title="Activities">
        <Load of={activities}>{list => !list.length ? <Empty>None yet.</Empty> : <ul className="list">{list.map(a => <li key={a.id}>{a.title}<span className="right">{a.type}{a.verified ? ', verified' : ''}</span></li>)}</ul>}</Load>
      </Panel>
      <Panel title="Mentor notes">
        <Load of={mentor}>{m => !m.notes.length ? <Empty>No mentor notes yet.</Empty> : m.notes.map((n, i) => <p key={i} className="quote">{n.note}<small>{n.name}, {niceDate(n.created_at)}</small></p>)}</Load>
        <Form submit="Add note" done="Note added. The student and parents can see it." fields={[['note', 'New note', 'area']]} onSubmit={async v => { await api(`/teacher/students/${s.id}/notes`, v); mentor.reload(); }} />
      </Panel>
    </>
  );
}

export function Inbox() {
  const { t } = useSettings();
  const data = useLoad('/teacher/inbox');
  const act = (path, body) => async () => { await api(`/teacher/${path}`, body); data.reload(); };
  const yesNo = (path, yes, no) => <span className="right row"><Action run={act(path, { approve: true })}>{yes}</Action><Action className="btn small ghost" run={act(path, { approve: false })}>{no}</Action></span>;
  return (
    <>
      <h1>{t('Inbox')}</h1>
      <Load of={data}>{d => (
        <>
          <Panel title="Leave and gate pass">
            {!d.requests.length ? <Empty>Nothing waiting.</Empty> : <ul className="list">{d.requests.map(r => <li key={r.id}><span><strong>{r.name}: {r.type === 'leave' ? 'leave' : 'gate pass'}</strong><small>{niceDate(r.from_date)} to {niceDate(r.to_date)}. {r.reason}</small></span>{yesNo(`requests/${r.id}`, 'Approve', 'Reject')}</li>)}</ul>}
          </Panel>
          <Panel title="Activities to verify">
            {!d.activities.length ? <Empty>Nothing waiting.</Empty> : <ul className="list">{d.activities.map(a => <li key={a.id}><span><strong>{a.name}: {a.title}</strong><small>{a.type}, {niceDate(a.date)}. {a.details}</small>{a.link && <a href={a.link} target="_blank" rel="noreferrer">Open link</a>}</span>{yesNo(`activities/${a.id}`, 'Verify', 'Remove')}</li>)}</ul>}
          </Panel>
          <Panel title="Meeting requests">
            {!d.meetings.length ? <Empty>Nothing waiting.</Empty> : <ul className="list">{d.meetings.map(m => <li key={m.id}><span><strong>{m.name}: {m.topic}</strong><small>Preferred {niceDate(m.preferred_date)}</small></span>{yesNo(`meetings/${m.id}`, 'Accept', 'Decline')}</li>)}</ul>}
          </Panel>
          {d.complaints.map(c => (
            <Panel key={c.id} title={`${c.name}: ${c.title}`} action={<Pill>{c.status}</Pill>}>
              <p>{c.body}</p><p className="muted">{c.category}, {c.login_id}</p>
              {c.replies.map((r, i) => <p key={i} className="quote"><strong>{r.name}:</strong> {r.body}</p>)}
              {c.status !== 'Resolved' && <Form submit="Update complaint" onSubmit={async v => { await api(`/teacher/complaints/${c.id}`, v); data.reload(); }}
                fields={[['status', 'Status', 'select', { options: ['In Review', 'Resolved'] }], ['reply', 'Reply', 'text', { optional: true }]]} />}
            </Panel>
          ))}
        </>
      )}</Load>
    </>
  );
}

export function Classwork() {
  const { t } = useSettings();
  const { subjects } = useSubject();
  const data = useLoad('/teacher/assignments');
  const departments = useLoad('/departments').data || [];
  const subjectField = ['subject_id', 'Subject', 'select', { options: subjects.map(s => [s.id, s.name]) }];
  const post = path => v => api(path, v);
  return (
    <>
      <h1>{t('Classwork')}</h1>
      <div className="grid">
        <Panel title="New assignment">
          {!subjects.length ? <Empty>No subjects assigned to you yet.</Empty> : (
            <Form submit="Post assignment" done="Posted." onSubmit={async v => { await api('/teacher/assignments', v); data.reload(); }}
              fields={[subjectField, ['title', 'Title'], ['due_date', 'Due date', 'date', { min: todayStr() }], ['details', 'Instructions', 'area']]} />
          )}
        </Panel>
        <Panel title="New notice"><Form submit="Post notice" done="Posted." onSubmit={post('/teacher/notices')}
          fields={[['title', 'Title'], ['department', 'Department', 'select', { optional: true, options: [['', 'Everyone'], ...departments.map(d => [d, d])] }], ['year', 'Year', 'select', { optional: true, options: [['', 'All years'], [1, 1], [2, 2], [3, 3], [4, 4]] }], ['body', 'Message', 'area']]} /></Panel>
        <Panel title="Share notes or a past paper">
          {!subjects.length ? <Empty>No subjects assigned to you yet.</Empty> : (
            <Form submit="Share" done="Shared." onSubmit={post('/teacher/resources')}
              fields={[subjectField, ['kind', 'Type', 'select', { options: [['notes', 'Notes'], ['paper', 'Previous paper']] }], ['title', 'Title'], ['url', 'Link (Drive, website)', 'url']]} />
          )}
        </Panel>
        <Panel title="New event"><Form submit="Add event" done="Added." onSubmit={post('/events')}
          fields={[['title', 'Title'], ['club', 'Club'], ['date', 'Date', 'date', { min: todayStr() }], ['venue', 'Venue'], ['details', 'Details', 'area']]} /></Panel>
      </div>
      <Load of={data}>{list => list.map(a => (
        <Panel key={a.id} title={a.title} action={<Pill>{`${a.submissions.length} submitted`}</Pill>}>
          <p className="muted">{a.subject}, due {niceDate(a.due_date)}</p>
          {a.submissions.map(s => (
            <div key={s.id} className="quote"><strong>{s.name}</strong><p>{s.content}</p>
              <Form key={`${s.id}-${s.grade ?? ''}-${s.feedback ?? ''}`} submit={s.grade ? 'Update grade' : 'Give grade'} initial={s} onSubmit={async v => { await api(`/teacher/submissions/${s.id}`, v); data.reload(); }}
                fields={[['grade', 'Grade'], ['feedback', 'Feedback', 'text', { optional: true }]]} />
            </div>
          ))}
        </Panel>
      ))}</Load>
    </>
  );
}
