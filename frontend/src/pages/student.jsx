// Student screens. Parents see the same screens for their child, read-only.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, download } from '../api.js';
import { useSettings } from '../i18n.jsx';
import Rings from '../components/Rings.jsx';
import { useLoad, Load, Panel, Empty, Pill, Meter, Form, Action, niceDate, todayStr } from '../components/ui.jsx';

export function Home({ sid, readOnly, name }) {
  const { t } = useSettings();
  const growth = useLoad(`/students/${sid}/growth`);
  const gate = useLoad(`/students/${sid}/gate`);
  const schedule = useLoad(`/students/${sid}/schedule`);
  const notices = useLoad('/notices');
  return (
    <>
      <h1>{readOnly ? `${name}'s progress` : `Hello, ${name.split(' ')[0]}`}</h1>
      <Load of={growth}>{g => (
        <>
          <div className="split">
            <Panel title={t('Your growth')} tone="deep">
              <Rings score={g.score} parts={g.parts} />
              <p>{g.streak > 0 ? `${g.streak} class days in a row without an absence.` : 'Attend every class today to start a streak.'}</p>
            </Panel>
            <Panel title={t('Do this next')}>
              {g.actions.length === 0 && <Empty>Everything is on track.</Empty>}
              <ol className="actions">
                {g.actions.map(a => (
                  <li key={a.title}>{readOnly ? <strong>{a.title}</strong> : <Link to={`/app/${a.link}`}><strong>{a.title}</strong></Link>}<span>{a.why}</span></li>
                ))}
              </ol>
            </Panel>
          </div>
          {!readOnly && <CheckInBox />}
          <div className="grid">
            <Panel title={t('Internal marks trend')}>
              <div className="bars">
                {g.trend.map((x, i) => (
                  <div key={x.exam}>
                    <b>{x.percent == null ? '' : `${x.percent}%`}</b>
                    <i style={{ height: `${x.percent || 2}%` }} />
                    <span>Internal {i + 1}</span>
                  </div>
                ))}
              </div>
              {g.weak.map(w => <p key={w.id} className="msg bad">{w.name}: {w.reason.toLowerCase()}.</p>)}
            </Panel>
            <Panel title="SGPA goal">
              {g.sgpas.length ? g.sgpas.map(s => <p key={s.semester}>Semester {s.semester}<strong className="right">{s.sgpa}</strong></p>) : <Empty>No finished semester yet.</Empty>}
              {g.targetSgpa != null && <p>Target<strong className="right">{g.targetSgpa}</strong></p>}
              {!readOnly && <Form submit="Set target" fields={[['target_sgpa', 'Target SGPA', 'number', { min: 0, max: 10, step: 0.1 }]]}
                onSubmit={async v => { await api(`/students/${sid}/target`, v, 'PUT'); growth.reload(); }} />}
            </Panel>
            <Panel title={t('Entries and exits')}>
              <Load of={gate}>{x => (
                <>
                  <div className="counts">
                    <div><b>{x.today.in}</b><span>in today</span></div><div><b>{x.today.out}</b><span>out today</span></div>
                    <div><b>{x.month.in}</b><span>in this month</span></div><div><b>{x.month.out}</b><span>out this month</span></div>
                  </div>
                  <ul className="list">{x.recent.slice(0, 4).map((r, i) => <li key={i}><Pill tone={r.direction === 'IN' ? 'good' : 'warn'}>{r.direction}</Pill>{niceDate(r.date)}<span className="right">{r.time}</span></li>)}</ul>
                </>
              )}</Load>
            </Panel>
            <Panel title={t('Upcoming exams')}>
              <Load of={schedule}>{s => s.exams.length === 0 ? <Empty>No exams scheduled.</Empty> : (
                <ul className="list">{s.exams.map((e, i) => {
                  const days = Math.round((new Date(e.date) - new Date(todayStr())) / 86400000);
                  return <li key={i}><span><strong>{e.subject}</strong><small>{e.name}, {niceDate(e.date)}</small></span><span className="right">{days === 0 ? 'Today' : `${days} days`}</span></li>;
                })}</ul>
              )}</Load>
            </Panel>
            <Panel title={t('Badges')}>
              <ul className="badges">{g.badges.map(b => <li key={b.name} className={b.earned ? 'earned' : ''} title={b.hint}><strong>{b.name}</strong><small>{b.earned ? 'Earned' : b.hint}</small></li>)}</ul>
            </Panel>
            <Panel title={t('Notices')}>
              <Load of={notices}>{list => <ul className="list stack">{list.slice(0, 4).map(n => <li key={n.id}><strong>{n.title}</strong><small>{n.body}</small></li>)}</ul>}</Load>
            </Panel>
          </div>
        </>
      )}</Load>
    </>
  );
}

function CheckInBox() {
  const open = useLoad('/checkin');
  if (!open.data?.length) return null;
  return (
    <Panel title="Class check-in is open" tone="alert">
      <Form submit="Mark me present" onSubmit={async v => { const r = await api('/checkin', v); return { message: `Present for ${r.subject}.` }; }}
        fields={[['session_id', 'Class', 'select', { options: open.data.map(s => [s.id, s.subject]) }], ['code', '6-digit code on the board', 'text', { inputMode: 'numeric', pattern: '\\d{6}', maxLength: 6 }]]} />
    </Panel>
  );
}

export function Attendance({ sid }) {
  const { t } = useSettings();
  const [month, setMonth] = useState(todayStr().slice(0, 7));
  const [day, setDay] = useState(null);
  const data = useLoad(`/students/${sid}/attendance?month=${month}`);
  return (
    <>
      <h1>{t('Attendance')}</h1>
      <Load of={data}>{({ records, gate, summary }) => {
        const [y, m] = month.split('-').map(Number);
        const blanks = (new Date(y, m - 1, 1).getDay() + 6) % 7;
        const cells = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, '0')}`;
          const rows = records.filter(r => r.date === date);
          const present = rows.filter(r => r.status === 'P').length;
          const state = !rows.length ? '' : present === rows.length ? 'full' : present ? 'part' : 'none';
          return { date, n: i + 1, rows, state, present };
        });
        const picked = cells.find(c => c.date === day);
        return (
          <>
            <div className="split">
              <Panel title="Calendar" action={<input type="month" aria-label="Month" value={month} max={todayStr().slice(0, 7)} onChange={e => { if (e.target.value) { setMonth(e.target.value); setDay(null); } }} />}>
                <div className="calendar">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <span key={d}>{d}</span>)}
                  {Array.from({ length: blanks }, (_, i) => <i key={i} />)}
                  {cells.map(c => <button key={c.date} className={`${c.state} ${c.date === day ? 'picked' : ''}`} onClick={() => setDay(c.date)} aria-label={`${c.date}: ${c.rows.length ? `${c.present} of ${c.rows.length} classes attended` : 'no classes'}`}>{c.n}{c.rows.length > 0 && <small>{c.present}/{c.rows.length}</small>}</button>)}
                </div>
                <p className="legend">{[['full', 'All present'], ['part', 'Some missed'], ['none', 'Absent']].map(([c, l]) => <span key={c}><i className={c} />{l}</span>)}</p>
              </Panel>
              <Panel title={picked ? niceDate(picked.date) : 'Day details'}>
                {!picked && <Empty>Choose a date to see each class and gate time.</Empty>}
                {picked && !picked.rows.length && <Empty>No classes recorded.</Empty>}
                {picked && (
                  <ul className="list">
                    {picked.rows.map(r => <li key={r.subject}>{r.subject}<span className="right"><Pill tone={r.status === 'P' ? 'good' : 'bad'}>{r.status === 'P' ? 'Present' : 'Absent'}</Pill></span></li>)}
                    {gate.filter(g => g.date === day).map((g, i) => <li key={i}>{g.direction === 'IN' ? 'Entered campus' : 'Left campus'}<span className="right">{g.time}</span></li>)}
                  </ul>
                )}
              </Panel>
            </div>
            <Panel title={`This semester: ${summary.percent}%`}>
              <div className="table"><table>
                <thead><tr><th>Subject</th><th>Attended</th><th className="w40">Percent (line at 75%)</th><th>What it means</th></tr></thead>
                <tbody>{summary.subjects.map(s => (
                  <tr key={s.id}><td>{s.name}</td><td>{s.present}/{s.total}</td><td><Meter value={s.percent} min={75} /> {s.percent}%</td>
                    <td>{!s.total ? 'No classes yet' : s.need ? <Pill tone="bad">Attend next {s.need}</Pill> : <Pill tone="good">Can miss {s.canMiss}</Pill>}</td></tr>
                ))}</tbody>
              </table></div>
            </Panel>
          </>
        );
      }}</Load>
    </>
  );
}

export function Marks({ sid, semester: current }) {
  const { t } = useSettings();
  const [semester, setSemester] = useState(current);
  const data = useLoad(`/students/${sid}/marks?semester=${semester}`);
  return (
    <>
      <h1>{t('Marks')}</h1>
      <Panel title={`Semester ${semester}`} action={
        <span className="row">
          <select aria-label="Semester" value={semester} onChange={e => setSemester(Number(e.target.value))}>{Array.from({ length: current }, (_, i) => <option key={i} value={i + 1}>Semester {i + 1}</option>)}</select>
          <Action run={() => download(`/students/${sid}/marksheet.pdf?semester=${semester}`, `marksheet-sem${semester}.pdf`)}>{t('Download marksheet')}</Action>
        </span>}>
        <Load of={data}>{r => !r.subjects.length ? <Empty>No subjects recorded for this semester.</Empty> : (
          <>
            <div className="table"><table>
              <thead><tr><th>Subject</th><th>Internal 1</th><th>Internal 2</th><th>Internal 3</th><th>Semester exam</th><th>Total</th><th>Grade</th></tr></thead>
              <tbody>{r.subjects.map(s => (
                <tr key={s.id}><td>{s.name}<small>{s.code}</small></td>{['I1', 'I2', 'I3', 'SEM', 'total', 'grade'].map(k => <td key={k}>{s[k] ?? '-'}</td>)}</tr>
              ))}</tbody>
            </table></div>
            <p className="muted">Internals are out of 30 and the semester exam out of 70. {r.sgpa != null ? <strong>SGPA {r.sgpa}</strong> : 'SGPA appears when all results are published.'}</p>
          </>
        )}</Load>
      </Panel>
    </>
  );
}

export function Assignments({ sid, readOnly }) {
  const { t } = useSettings();
  const data = useLoad(`/students/${sid}/assignments`);
  return (
    <>
      <h1>{t('Assignments')}</h1>
      <Load of={data}>{list => !list.length ? <Empty>No assignments yet.</Empty> : list.map(a => (
        <Panel key={a.id} title={a.title} action={<Pill tone={a.grade ? 'good' : a.content ? 'warn' : 'bad'}>{a.grade ? `Grade ${a.grade}` : a.content ? 'Submitted' : 'Not submitted'}</Pill>}>
          <p className="muted">{a.subject}, due {niceDate(a.due_date)}</p>
          <p>{a.details}</p>
          {a.content && <p className="quote">{a.content}</p>}
          {a.feedback && <p className="msg good">Teacher: {a.feedback}</p>}
          {!readOnly && !a.grade && <Form submit={a.content ? 'Replace answer' : 'Submit answer'} done="Submitted."
            fields={[['content', 'Your answer or a link to it', 'area']]}
            onSubmit={async v => { await api(`/students/${sid}/assignments/${a.id}`, v); data.reload(); }} />}
        </Panel>
      ))}</Load>
    </>
  );
}

export function Plan({ sid }) {
  const { t } = useSettings();
  const data = useLoad(`/students/${sid}/plan`);
  return (
    <>
      <h1>{t('Study plan')}</h1>
      <p className="muted">Built from your latest internal marks. Weaker subjects get more days.</p>
      <Load of={data}>{p => (
        <>
          <Panel title="Focus first">
            {!p.focus.length ? <Empty>No subjects found for your semester.</Empty> : (
              <ul className="list">{p.focus.map(f => <li key={f.name}><span><strong>{f.name}</strong><small>{f.exam ? `${f.exam.name} on ${niceDate(f.exam.date)}` : 'No exam scheduled'}</small></span><span className="right">{f.percent}% latest</span></li>)}</ul>
            )}
          </Panel>
          <Panel title="Your week">
            {!p.week.length ? <Empty>No study plan available yet.</Empty> : (
              <ul className="list">{p.week.map(d => <li key={d.day}><strong className="day">{d.day}</strong><span>{d.subject}<small>{d.task}</small></span><span className="right">{d.minutes} min</span></li>)}</ul>
            )}
          </Panel>
        </>
      )}</Load>
    </>
  );
}

export function Portfolio({ sid, readOnly }) {
  const { t } = useSettings();
  const data = useLoad(`/students/${sid}/activities`);
  return (
    <>
      <h1>{t('Portfolio')}</h1>
      <Panel title="Activities and certificates" action={<Action run={() => download(`/students/${sid}/resume.pdf`, 'resume.pdf')}>Download resume</Action>}>
        <Load of={data}>{list => !list.length ? <Empty>Add your first project, certificate, sport or event.</Empty> : (
          <ul className="list">{list.map(a => (
            <li key={a.id}><span><strong>{a.title}</strong><small>{a.type}, {niceDate(a.date)}{a.details ? `. ${a.details}` : ''}</small>{a.link && <a href={a.link} target="_blank" rel="noreferrer">Open link</a>}</span>
              <span className="right"><Pill tone={a.verified ? 'good' : 'warn'}>{a.verified ? 'Verified' : 'Awaiting teacher'}</Pill></span></li>
          ))}</ul>
        )}</Load>
      </Panel>
      {!readOnly && (
        <Panel title="Add an activity">
          <Form submit="Add activity" done="Added. A teacher will verify it." onSubmit={async v => { await api(`/students/${sid}/activities`, v); data.reload(); }} fields={[
            ['type', 'Type', 'select', { options: ['Project', 'Certificate', 'Internship', 'Sports', 'Cultural', 'Volunteering'] }],
            ['title', 'Title'], ['date', 'Date', 'date', { max: todayStr() }], ['link', 'Link', 'url', { optional: true }], ['details', 'Details', 'area', { optional: true }]]} />
        </Panel>
      )}
    </>
  );
}

export function Requests({ sid, readOnly }) {
  const { t } = useSettings();
  const data = useLoad(`/students/${sid}/requests`);
  const [reqType, setReqType] = useState('leave');
  return (
    <>
      <h1>{t('Leave and gate pass')}</h1>
      {!readOnly && (
        <Panel title="New request">
          <Form submit="Send request" done="Sent to your department." onSubmit={async v => { await api(`/students/${sid}/requests`, v); setReqType('leave'); data.reload(); }} fields={[
            ['type', 'Type', 'select', { options: [['leave', 'Leave'], ['gatepass', 'Gate pass (one day)']], onChange: e => setReqType(e.target.value) }],
            ['from_date', reqType === 'gatepass' ? 'Date' : 'From', 'date'],
            ...(reqType === 'leave' ? [['to_date', 'To', 'date']] : []),
            ['reason', 'Reason', 'area']]} />
        </Panel>
      )}
      <Panel title="History">
        <Load of={data}>{list => !list.length ? <Empty>No requests yet.</Empty> : (
          <ul className="list">{list.map(r => <li key={r.id}><span><strong>{r.type === 'leave' ? 'Leave' : 'Gate pass'}</strong><small>{niceDate(r.from_date)}{r.to_date !== r.from_date ? ` to ${niceDate(r.to_date)}` : ''}. {r.reason}</small></span><span className="right"><Pill>{r.status}</Pill></span></li>)}</ul>
        )}</Load>
      </Panel>
    </>
  );
}

export function Complaints({ sid }) {
  const { t } = useSettings();
  const data = useLoad(`/students/${sid}/complaints`);
  return (
    <>
      <h1>{t('Complaints')}</h1>
      <Panel title="Raise a complaint or ask a question">
        <p className="muted">Only you and your department staff can read this.</p>
        <Form submit="Send" done="Sent. Track its status below." onSubmit={async v => { await api(`/students/${sid}/complaints`, v); data.reload(); }} fields={[
          ['category', 'About', 'select', { options: ['Academics', 'Attendance', 'Marks', 'Facilities', 'Safety', 'Question', 'Other'] }], ['title', 'Subject'], ['body', 'Details', 'area']]} />
      </Panel>
      <Load of={data}>{list => list.map(c => (
        <Panel key={c.id} title={c.title} action={<Pill>{c.status}</Pill>}>
          <ol className="steps">{['Submitted', 'In Review', 'Resolved'].map((s, i) => <li key={s} className={i <= ['Submitted', 'In Review', 'Resolved'].indexOf(c.status) ? 'done' : ''}>{s}</li>)}</ol>
          <p>{c.body}</p><p className="muted">{c.category}, {niceDate(c.created_at)}</p>
          {c.replies.map((r, i) => <p key={i} className="quote"><strong>{r.name}:</strong> {r.body}</p>)}
        </Panel>
      ))}</Load>
    </>
  );
}

export function Mentor({ sid }) {
  const { t } = useSettings();
  const data = useLoad(`/students/${sid}/mentor`);
  return (
    <>
      <h1>{t('Mentor')}</h1>
      <Load of={data}>{m => !m.mentor ? <Empty>No mentor has been assigned yet.</Empty> : (
        <>
          <Panel title={m.mentor.name}>
            <p className="muted">{[m.mentor.email, m.mentor.phone].filter(Boolean).join(', ')}</p>
            <Form submit="Request a meeting" done="Request sent." onSubmit={async v => { await api(`/students/${sid}/meetings`, v); data.reload(); }}
              fields={[['topic', 'What would you like to discuss?'], ['preferred_date', 'Preferred date', 'date', { min: todayStr() }]]} />
          </Panel>
          <Panel title="Meetings">
            {!m.meetings.length ? <Empty>No meetings requested.</Empty> : <ul className="list">{m.meetings.map(x => <li key={x.id}><span><strong>{x.topic}</strong><small>{niceDate(x.preferred_date)}, asked by {x.requester}{x.reply ? `. Reply: ${x.reply}` : ''}</small></span><span className="right"><Pill>{x.status}</Pill></span></li>)}</ul>}
          </Panel>
          <Panel title="Mentor notes">
            {!m.notes.length ? <Empty>No notes yet.</Empty> : m.notes.map((n, i) => <p key={i} className="quote">{n.note}<small>{n.name}, {niceDate(n.created_at)}</small></p>)}
          </Panel>
        </>
      )}</Load>
    </>
  );
}

export function Campus({ sid, readOnly, role }) {
  const { t } = useSettings();
  const events = useLoad('/events');
  const schedule = useLoad(sid ? `/students/${sid}/schedule` : null);
  const resources = useLoad(sid ? `/students/${sid}/resources` : null);
  const notices = useLoad('/notices');
  return (
    <>
      <h1>{t('Campus')}</h1>
      {sid && (
        <Panel title="Timetable">
          <Load of={schedule}>{s => (
            <div className="week">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
              <div key={d}><strong>{d}</strong>{s.timetable.filter(x => x.weekday === i + 1).map((x, idx) => <p key={`${x.start_time}-${x.subject}-${idx}`}>{x.start_time}<span>{x.subject}</span><small>{x.room}</small></p>)}</div>
            ))}</div>
          )}</Load>
        </Panel>
      )}
      <div className="grid">
        <Panel title="Clubs and events">
          <Load of={events}>{list => !list.length ? <Empty>No upcoming events.</Empty> : <ul className="list">{list.map(e => (
            <li key={e.id}><span><strong>{e.title}</strong><small>{e.club}, {niceDate(e.date)}, {e.venue}. {e.details} {e.going} going.</small></span>
              {role === 'student' && !readOnly && <span className="right"><Action className={`btn small ${e.joined ? 'ghost' : ''}`} run={async () => { await api(`/events/${e.id}/toggle`, {}); events.reload(); }}>{e.joined ? 'Leave' : 'Join'}</Action></span>}</li>
          ))}</ul>}</Load>
        </Panel>
        {sid && (
          <Panel title="Notes and previous papers">
            <Load of={resources}>{list => !list.length ? <Empty>Nothing shared yet.</Empty> : <ul className="list">{list.map((r, i) => <li key={i}><span><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a><small>{r.subject}, {r.kind === 'paper' ? 'previous paper' : 'notes'}</small></span></li>)}</ul>}</Load>
          </Panel>
        )}
        <Panel title={t('Notices')}>
          <Load of={notices}>{list => <ul className="list stack">{list.map(n => <li key={n.id}><strong>{n.title}</strong><small>{n.body} ({n.author}, {niceDate(n.created_at)})</small></li>)}</ul>}</Load>
        </Panel>
      </div>
    </>
  );
}

export function Forum({ user }) {
  const { t } = useSettings();
  const data = useLoad('/forum');
  const canDelete = p => user.role !== 'student' || p.user_id === user.id;
  const remove = p => confirm('Delete this post?') && api(`/forum/${p.id}`, null, 'DELETE').then(data.reload).catch(e => alert(e.message));
  const post = async v => { await api('/forum', v); data.reload(); };
  return (
    <>
      <h1>{t('Forum')}</h1>
      <Panel title="Ask a question">
        <Form submit="Post" done="Posted." onSubmit={post} fields={[['title', 'Question'], ['body', 'Details', 'area']]} />
      </Panel>
      <Load of={data}>{list => list.map(p => (
        <Panel key={p.id} title={p.title} action={canDelete(p) && <button className="link" onClick={() => remove(p)}>Delete</button>}>
          <p>{p.body}</p><p className="muted">{p.name}, {niceDate(p.created_at)}</p>
          {p.replies.map(r => <p key={r.id} className="quote">{r.body}<small>{r.name}{r.role === 'teacher' ? ' (teacher)' : ''}{canDelete(r) && <button className="link" onClick={() => remove(r)}>Delete</button>}</small></p>)}
          <Form submit="Reply" done="Replied." onSubmit={v => post({ ...v, parent_id: p.id })} fields={[['body', 'Your reply']]} />
        </Panel>
      ))}</Load>
    </>
  );
}
