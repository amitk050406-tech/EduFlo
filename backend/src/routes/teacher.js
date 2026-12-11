import { Router } from 'express';
import { createHmac, randomBytes } from 'node:crypto';
import { all, get, run, transaction } from '../db.js';
import { allow, studentFor, PUBLIC_FIELDS } from '../auth.js';
import { growthFor, marksFor, EXAM_MAX } from '../growth.js';
import { fail, text, isoDate, webLink, today, notify } from '../util.js';

export const router = Router();
router.use(allow('teacher', 'admin'));

const isAdmin = u => u.role === 'admin';
// Teachers can only change records for subjects they teach
function ownSubject(user, id) {
  const s = get('SELECT * FROM subjects WHERE id=?', Number(id));
  if (!s) fail(404, 'Subject not found.');
  if (!isAdmin(user) && s.teacher_id !== user.id) fail(403, 'You can only change your own subjects.');
  return s;
}
const classOf = sub => all(`SELECT id, name, login_id FROM users WHERE role='student' AND status='active'
  AND department=? AND semester=? ORDER BY login_id`, sub.department, sub.semester);

router.get('/subjects', (req, res) => res.json(isAdmin(req.user)
  ? all('SELECT * FROM subjects ORDER BY department, semester, code')
  : all('SELECT * FROM subjects WHERE teacher_id=? ORDER BY semester DESC, code', req.user.id)));

/* Account approval: limited to the teacher's department and assigned years */
const canApprove = (user, s) => isAdmin(user) ||
  (s.department === user.department && !!get('SELECT 1 x FROM teacher_years WHERE teacher_id=? AND year=?', user.id, s.year));

router.get('/pending', (req, res) => res.json(
  all(`SELECT ${PUBLIC_FIELDS}, created_at FROM users WHERE role='student' AND status='pending' ORDER BY department, year, login_id`)
    .filter(s => canApprove(req.user, s))));

router.post('/pending/:id', (req, res) => {
  const s = get("SELECT * FROM users WHERE id=? AND role='student' AND status='pending'", Number(req.params.id));
  if (!s) fail(404, 'This request is no longer pending.');
  if (!canApprove(req.user, s)) fail(403, 'This student is outside your department or years.');
  const approve = req.body.approve === true;
  run('UPDATE users SET status=?, mentor_id=? WHERE id=?', approve ? 'active' : 'rejected',
    approve && req.user.role === 'teacher' ? req.user.id : null, s.id);
  res.json({ ok: true });
});

/* Students */
router.get('/students', (req, res) => {
  const list = all(`SELECT ${PUBLIC_FIELDS} FROM users WHERE role='student' AND status='active' ORDER BY department, year, login_id`);
  res.json(list.map(s => {
    const g = growthFor(s.id);
    const reasons = [];
    if (g.attendance.total && g.attendance.percent < 75) reasons.push(`Attendance ${g.attendance.percent}%`);
    if (g.weak.length) reasons.push(`Marks falling in ${g.weak.map(w => w.name).join(', ')}`);
    return { ...s, score: g.score, attendance: g.attendance.total ? g.attendance.percent : null, reasons };
  }));
});
router.post('/students/:id/notes', (req, res) => {
  const s = studentFor(req.user, req.params.id);
  run('INSERT INTO mentor_notes (student_id,teacher_id,note) VALUES (?,?,?)', s.id, req.user.id, text(req.body, 'note', { max: 1000 }));
  notify(s.id, 'New mentor note', `${req.user.name} added a note.`);
  res.status(201).json({ ok: true });
});

/* Manual attendance */
router.get('/attendance', (req, res) => {
  const sub = ownSubject(req.user, req.query.subject_id);
  const date = isoDate(req.query, 'date');
  const marked = Object.fromEntries(all('SELECT student_id, status FROM attendance WHERE subject_id=? AND date=?', sub.id, date).map(r => [r.student_id, r.status]));
  res.json(classOf(sub).map(s => ({ ...s, status: marked[s.id] || null })));
});

function mark(studentId, sub, date, status, method, by) {
  const before = get('SELECT status FROM attendance WHERE student_id=? AND subject_id=? AND date=?', studentId, sub.id, date);
  run(`INSERT INTO attendance (student_id,subject_id,date,status,method,marked_by) VALUES (?,?,?,?,?,?)
    ON CONFLICT(student_id,subject_id,date) DO UPDATE SET status=excluded.status, method=excluded.method, marked_by=excluded.marked_by`,
    studentId, sub.id, date, status, method, by);
  if (status === 'A' && before?.status !== 'A') notify(studentId, 'Marked absent', `${sub.name} on ${date}`);
}

router.post('/attendance', (req, res) => {
  const sub = ownSubject(req.user, req.body.subject_id);
  const date = isoDate(req.body, 'date');
  if (date > today()) fail(400, 'You cannot mark attendance for a future date.');
  const ids = new Set(classOf(sub).map(s => s.id));
  const records = Array.isArray(req.body.records) ? req.body.records : [];
  transaction(() => {
    for (const r of records) {
      if (!ids.has(r.student_id) || !['P', 'A'].includes(r.status)) fail(400, 'The class list has changed. Reload and try again.');
      mark(r.student_id, sub, date, r.status, 'manual', req.user.id);
    }
  });
  res.json({ saved: records.length });
});

/* QR attendance: the code changes every 20 seconds */
export const STEP = 20_000;
export const codeFor = (session, step = Math.floor(Date.now() / STEP)) =>
  String(createHmac('sha256', session.secret).update(String(step)).digest().readUInt32BE(0) % 1_000_000).padStart(6, '0');

const ownSession = req => {
  const q = get('SELECT * FROM qr_sessions WHERE id=?', Number(req.params.id));
  if (!q) fail(404, 'Session not found.');
  ownSubject(req.user, q.subject_id);
  return q;
};
router.post('/qr', (req, res) => {
  const sub = ownSubject(req.user, req.body.subject_id);
  const r = run('INSERT INTO qr_sessions (subject_id,teacher_id,date,secret,expires_at) VALUES (?,?,?,?,?)',
    sub.id, req.user.id, today(), randomBytes(24).toString('hex'), Date.now() + 10 * 60_000);
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});
router.get('/qr/:id', (req, res) => {
  const q = ownSession(req);
  const sub = get('SELECT * FROM subjects WHERE id=?', q.subject_id);
  const present = all(`SELECT u.name, u.login_id FROM attendance a JOIN users u ON u.id=a.student_id
    WHERE a.subject_id=? AND a.date=? AND a.status='P' ORDER BY u.login_id`, q.subject_id, q.date);
  const open = !q.closed && Date.now() < q.expires_at;
  res.json({ open, code: open ? codeFor(q) : null, secondsLeft: Math.ceil((STEP - (Date.now() % STEP)) / 1000), present, total: classOf(sub).length });
});
// Closing marks everyone who did not check in as absent
router.post('/qr/:id/close', (req, res) => {
  const q = ownSession(req);
  if (q.closed) fail(400, 'This session is already closed.');
  const sub = get('SELECT * FROM subjects WHERE id=?', q.subject_id);
  let absent = 0;
  transaction(() => {
    for (const s of classOf(sub))
      if (!get('SELECT 1 x FROM attendance WHERE student_id=? AND subject_id=? AND date=?', s.id, sub.id, q.date)) {
        mark(s.id, sub, q.date, 'A', 'qr', req.user.id); absent++;
      }
    run('UPDATE qr_sessions SET closed=1 WHERE id=?', q.id);
  });
  res.json({ absent });
});

/* Marks: saved as draft, then published. Every change is recorded. */
const examOf = v => (Object.hasOwn(EXAM_MAX, v) ? v : fail(400, 'Choose an exam.'));
router.get('/marks', (req, res) => {
  const sub = ownSubject(req.user, req.query.subject_id);
  const exam = examOf(req.query.exam);
  const marks = Object.fromEntries(all('SELECT student_id, score, published FROM marks WHERE subject_id=? AND exam=?', sub.id, exam).map(m => [m.student_id, m]));
  res.json({
    max: EXAM_MAX[exam],
    students: classOf(sub).map(s => ({ ...s, score: marks[s.id]?.score ?? null, published: !!marks[s.id]?.published })),
    history: all(`SELECT h.old_score, h.new_score, h.changed_at, s.login_id, u.name changed_by FROM marks_history h
      JOIN users s ON s.id=h.student_id JOIN users u ON u.id=h.changed_by
      WHERE h.subject_id=? AND h.exam=? ORDER BY h.id DESC LIMIT 20`, sub.id, exam),
  });
});
router.post('/marks', (req, res) => {
  const sub = ownSubject(req.user, req.body.subject_id);
  const exam = examOf(req.body.exam);
  const publish = req.body.publish === true;
  const byReg = new Map(classOf(sub).map(s => [s.login_id.toUpperCase(), s]));
  const records = Array.isArray(req.body.records) ? req.body.records : [];
  let changed = 0;
  transaction(() => {
    for (const r of records) {
      const s = byReg.get(String(r.registration_number).trim().toUpperCase());
      if (!s) fail(400, `${r.registration_number} is not in this class. Nothing was saved.`);
      const score = Number(r.score);
      if (r.score === '' || r.score === null || !(score >= 0 && score <= EXAM_MAX[exam]))
        fail(400, `Marks for ${s.login_id} must be between 0 and ${EXAM_MAX[exam]}. Nothing was saved.`);
      const old = get('SELECT score, published FROM marks WHERE student_id=? AND subject_id=? AND exam=?', s.id, sub.id, exam);
      const published = publish || old?.published ? 1 : 0;
      if (old && old.score === score && old.published === published) continue;
      run(`INSERT INTO marks (student_id,subject_id,exam,score,max,published,updated_by) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(student_id,subject_id,exam) DO UPDATE SET score=excluded.score, published=excluded.published,
        updated_by=excluded.updated_by, updated_at=CURRENT_TIMESTAMP`, s.id, sub.id, exam, score, EXAM_MAX[exam], published, req.user.id);
      if (!old || old.score !== score)
        run('INSERT INTO marks_history (student_id,subject_id,exam,old_score,new_score,changed_by) VALUES (?,?,?,?,?,?)', s.id, sub.id, exam, old?.score ?? null, score, req.user.id);
      if (published) notify(s.id, old?.published ? 'Marks updated' : 'Marks published', `${sub.name} ${exam}: ${score}/${EXAM_MAX[exam]}`);
      changed++;
    }
  });
  res.json({ changed });
});

/* Inbox: complaints, leave/gate pass, activities, meetings */
const mine = u => (isAdmin(u) ? ['1=1'] : ['u.department=?', u.department]);
router.get('/inbox', (req, res) => {
  const [where, ...p] = mine(req.user);
  const join = t => `FROM ${t} x JOIN users u ON u.id=x.student_id WHERE ${where}`;
  const complaints = all(`SELECT x.*, u.name, u.login_id ${join('complaints')} ORDER BY x.status='Resolved', x.id DESC`, ...p);
  for (const c of complaints) c.replies = all(`SELECT r.body, r.created_at, u.name FROM complaint_replies r JOIN users u ON u.id=r.user_id WHERE complaint_id=? ORDER BY r.id`, c.id);
  res.json({
    complaints,
    requests: all(`SELECT x.*, u.name, u.login_id ${join('requests')} AND x.status='Pending' ORDER BY x.id`, ...p),
    activities: all(`SELECT x.*, u.name, u.login_id ${join('activities')} AND x.verified=0 ORDER BY x.id`, ...p),
    meetings: all(`SELECT x.*, u.name, u.login_id FROM meetings x JOIN users u ON u.id=x.student_id
      WHERE x.status='Pending' ${isAdmin(req.user) ? '' : 'AND x.teacher_id=?'}`, ...(isAdmin(req.user) ? [] : [req.user.id])),
  });
});
function inDept(req, table) {
  const row = get(`SELECT x.*, u.department FROM ${table} x JOIN users u ON u.id=x.student_id WHERE x.id=?`, Number(req.params.id));
  if (!row) fail(404, 'Not found.');
  if (!isAdmin(req.user) && row.department !== req.user.department) fail(403, 'This belongs to another department.');
  return row;
}
router.post('/complaints/:id', (req, res) => {
  const c = inDept(req, 'complaints');
  const status = ['In Review', 'Resolved'].includes(req.body.status) ? req.body.status : fail(400, 'Choose a status.');
  const reply = text(req.body, 'reply', { max: 1000, optional: true });
  if (reply) run('INSERT INTO complaint_replies (complaint_id,user_id,body) VALUES (?,?,?)', c.id, req.user.id, reply);
  run("UPDATE complaints SET status=?, resolved_at=CASE WHEN ?='Resolved' THEN CURRENT_TIMESTAMP END WHERE id=?", status, status, c.id);
  notify(c.student_id, `Complaint ${status.toLowerCase()}`, c.title, { parents: false });
  res.json({ ok: true });
});
const decision = req => (req.body.approve === true ? 'Approved' : 'Rejected');
router.post('/requests/:id', (req, res) => {
  const r = inDept(req, 'requests');
  run('UPDATE requests SET status=?, decided_by=? WHERE id=?', decision(req), req.user.id, r.id);
  notify(r.student_id, `${r.type === 'leave' ? 'Leave' : 'Gate pass'} ${decision(req).toLowerCase()}`, `${r.from_date} to ${r.to_date}`);
  res.json({ ok: true });
});
router.post('/activities/:id', (req, res) => {
  const a = inDept(req, 'activities');
  if (req.body.approve === true) run('UPDATE activities SET verified=1, verified_by=? WHERE id=?', req.user.id, a.id);
  else run('DELETE FROM activities WHERE id=?', a.id);
  notify(a.student_id, req.body.approve === true ? 'Activity verified' : 'Activity not accepted', a.title);
  res.json({ ok: true });
});
router.post('/meetings/:id', (req, res) => {
  const m = get('SELECT * FROM meetings WHERE id=?', Number(req.params.id));
  if (!m || (!isAdmin(req.user) && m.teacher_id !== req.user.id)) fail(404, 'Meeting not found.');
  run('UPDATE meetings SET status=?, reply=? WHERE id=?', decision(req), text(req.body, 'reply', { max: 300, optional: true }), m.id);
  notify(m.student_id, `Meeting ${decision(req).toLowerCase()}`, `${m.topic} (${m.preferred_date})`);
  res.json({ ok: true });
});

/* Publish things for a class */
router.post('/notices', (req, res) => {
  const department = text(req.body, 'department', { max: 80, optional: true });
  const rawYear = req.body.year;
  const year = rawYear === '' || rawYear === null || rawYear === undefined ? null : Number(rawYear);
  if (year !== null && ![1, 2, 3, 4].includes(year)) fail(400, 'Choose a valid year.');
  run('INSERT INTO notices (title,body,department,year,author_id) VALUES (?,?,?,?,?)',
    text(req.body, 'title', { max: 120 }), text(req.body, 'body', { max: 2000 }), department, year, req.user.id);
  res.status(201).json({ ok: true });
});
router.get('/assignments', (req, res) => res.json(
  all(`SELECT a.*, s.name subject FROM assignments a JOIN subjects s ON s.id=a.subject_id
    ${isAdmin(req.user) ? '' : 'WHERE s.teacher_id=?'} ORDER BY a.due_date DESC`, ...(isAdmin(req.user) ? [] : [req.user.id]))
    .map(a => ({ ...a, submissions: all(`SELECT x.*, u.name, u.login_id FROM submissions x JOIN users u ON u.id=x.student_id WHERE assignment_id=?`, a.id) }))));
router.post('/assignments', (req, res) => {
  const sub = ownSubject(req.user, req.body.subject_id);
  const title = text(req.body, 'title', { max: 120 }), due = isoDate(req.body, 'due_date');
  run('INSERT INTO assignments (subject_id,title,details,due_date,created_by) VALUES (?,?,?,?,?)', sub.id, title, text(req.body, 'details', { max: 2000 }), due, req.user.id);
  for (const s of classOf(sub)) notify(s.id, 'New assignment', `${title}, due ${due}`, { parents: false });
  res.status(201).json({ ok: true });
});
router.post('/submissions/:id', (req, res) => {
  const x = get('SELECT x.*, a.subject_id, a.title FROM submissions x JOIN assignments a ON a.id=x.assignment_id WHERE x.id=?', Number(req.params.id));
  if (!x) fail(404, 'Submission not found.');
  ownSubject(req.user, x.subject_id);
  run('UPDATE submissions SET grade=?, feedback=? WHERE id=?', text(req.body, 'grade', { max: 20 }), text(req.body, 'feedback', { max: 1000, optional: true }), x.id);
  notify(x.student_id, 'Assignment checked', x.title);
  res.json({ ok: true });
});
router.post('/resources', (req, res) => {
  const sub = ownSubject(req.user, req.body.subject_id);
  run('INSERT INTO resources (subject_id,kind,title,url,added_by) VALUES (?,?,?,?,?)', sub.id,
    req.body.kind === 'paper' ? 'paper' : 'notes', text(req.body, 'title', { max: 120 }), webLink(req.body, 'url'), req.user.id);
  res.status(201).json({ ok: true });
});
router.get('/students/:id/marks-drafts', (req, res) => {
  const s = studentFor(req.user, req.params.id);
  res.json(marksFor(s.id, s.semester, true));
});
