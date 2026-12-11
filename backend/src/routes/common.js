// Notices, notifications, events, forum, QR check-in, parent, gate and admin
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { all, get, run } from '../db.js';
import { allow, PUBLIC_FIELDS } from '../auth.js';
import { codeFor, STEP } from './teacher.js';
import { fail, text, isoDate, today, nowTime, notify } from '../util.js';

export const router = Router();

router.get('/notices', (req, res) => {
  const u = req.user;
  const rows = all('SELECT n.*, a.name author FROM notices n JOIN users a ON a.id=n.author_id ORDER BY n.id DESC LIMIT 100');
  let audiences = [u];
  if (u.role === 'parent') audiences = all('SELECT s.department, s.year FROM users s JOIN parent_links p ON p.student_id=s.id WHERE p.parent_id=?', u.id);
  res.json(['admin', 'teacher'].includes(u.role) ? rows
    : rows.filter(n => audiences.some(a => (!n.department || n.department === a.department) && (!n.year || n.year === a.year))));
});
router.get('/notifications', (req, res) => res.json(all('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50', req.user.id)));
router.post('/notifications/read', (req, res) => { run('UPDATE notifications SET is_read=1 WHERE user_id=?', req.user.id); res.json({ ok: true }); });

router.get('/events', (req, res) => res.json(all(`SELECT e.*, (SELECT COUNT(*) FROM event_signups WHERE event_id=e.id) going,
  EXISTS(SELECT 1 FROM event_signups WHERE event_id=e.id AND student_id=?) joined FROM events e WHERE date>=? ORDER BY date`, req.user.id, today())));
router.post('/events/:id/toggle', allow('student'), (req, res) => {
  const id = Number(req.params.id);
  if (!get('SELECT 1 x FROM events WHERE id=?', id)) fail(404, 'Event not found.');
  if (get('SELECT 1 x FROM event_signups WHERE event_id=? AND student_id=?', id, req.user.id))
    run('DELETE FROM event_signups WHERE event_id=? AND student_id=?', id, req.user.id);
  else run('INSERT INTO event_signups VALUES (?,?)', id, req.user.id);
  res.json({ ok: true });
});
router.post('/events', allow('teacher', 'admin'), (req, res) => {
  run('INSERT INTO events (title,club,date,venue,details) VALUES (?,?,?,?,?)', text(req.body, 'title'), text(req.body, 'club'),
    isoDate(req.body, 'date'), text(req.body, 'venue'), text(req.body, 'details', { max: 1000 }));
  res.status(201).json({ ok: true });
});

const forumUsers = allow('student', 'teacher', 'admin');
router.get('/forum', forumUsers, (_req, res) => {
  const rows = all('SELECT p.*, u.name, u.role FROM posts p JOIN users u ON u.id=p.user_id ORDER BY p.id');
  res.json(rows.filter(p => !p.parent_id).reverse().map(p => ({ ...p, replies: rows.filter(r => r.parent_id === p.id) })));
});
router.post('/forum', forumUsers, (req, res) => {
  const parent = req.body.parent_id ? get('SELECT id FROM posts WHERE id=? AND parent_id IS NULL', Number(req.body.parent_id)) : null;
  if (req.body.parent_id && !parent) fail(404, 'That question was removed.');
  run('INSERT INTO posts (user_id,parent_id,title,body) VALUES (?,?,?,?)', req.user.id, parent?.id ?? null,
    parent ? null : text(req.body, 'title', { max: 140 }), text(req.body, 'body', { max: 2000 }));
  res.status(201).json({ ok: true });
});
router.delete('/forum/:id', forumUsers, (req, res) => {
  const p = get('SELECT * FROM posts WHERE id=?', Number(req.params.id));
  if (!p) fail(404, 'Post not found.');
  if (req.user.role === 'student' && p.user_id !== req.user.id) fail(403, 'You can only delete your own posts.');
  run('DELETE FROM posts WHERE id=?', p.id);
  res.json({ ok: true });
});

router.post('/checkin', allow('student'), (req, res) => {
  const q = get('SELECT * FROM qr_sessions WHERE id=?', Number(req.body.session_id));
  if (!q || q.closed || Date.now() > q.expires_at) fail(400, 'This attendance session is closed.');
  const sub = get('SELECT * FROM subjects WHERE id=?', q.subject_id);
  if (sub.department !== req.user.department || sub.semester !== req.user.semester) fail(403, 'This class is not on your timetable.');
  // Accept the current code and the one just before it
  const step = Math.floor(Date.now() / STEP), code = String(req.body.code || '').trim();
  if (code !== codeFor(q, step) && code !== codeFor(q, step - 1)) fail(400, 'That code has expired. Scan the new one.');
  run(`INSERT INTO attendance (student_id,subject_id,date,status,method,marked_by) VALUES (?,?,?,'P','qr',?)
    ON CONFLICT(student_id,subject_id,date) DO UPDATE SET status='P', method='qr', marked_by=excluded.marked_by`, req.user.id, sub.id, q.date, q.teacher_id);
  res.json({ subject: sub.name });
});
// Sessions a student can check in to right now (for typing the code by hand)
router.get('/checkin', allow('student'), (req, res) => res.json(all(`SELECT q.id, s.name subject FROM qr_sessions q JOIN subjects s ON s.id=q.subject_id
  WHERE q.closed=0 AND q.expires_at>? AND s.department=? AND s.semester=?`, Date.now(), req.user.department, req.user.semester)));

router.get('/children', allow('parent'), (req, res) => res.json(all(`SELECT u.id,u.name,u.login_id,u.department,u.year,u.semester
  FROM users u JOIN parent_links p ON p.student_id=u.id WHERE p.parent_id=? AND u.status='active'`, req.user.id)));

/* Gate desk: an ID card scanner types the registration number and presses Enter */
router.post('/gate', allow('gate', 'admin'), (req, res) => {
  const reg = text(req.body, 'registration_number', { max: 30 });
  const s = get("SELECT id,name,login_id,department,year FROM users WHERE login_id=? AND role='student' AND status='active'", reg);
  if (!s) fail(404, `No active student with number ${reg}.`);
  const date = today();
  const last = get('SELECT direction,date FROM gate_logs WHERE student_id=? ORDER BY id DESC LIMIT 1', s.id);
  const direction = ['IN', 'OUT'].includes(req.body.direction) ? req.body.direction
    : last?.date === date && last.direction === 'IN' ? 'OUT' : 'IN';
  const time = nowTime();
  run('INSERT INTO gate_logs (student_id,direction,date,time,recorded_by) VALUES (?,?,?,?,?)', s.id, direction, date, time, req.user.id);
  const pass = !!get("SELECT 1 x FROM requests WHERE student_id=? AND type='gatepass' AND status='Approved' AND from_date=?", s.id, date);
  notify(s.id, direction === 'IN' ? 'Entered campus' : 'Left campus', `${time} on ${date}`);
  res.status(201).json({ ...s, direction, time, gatepass: pass });
});

/* Admin */
const admin = allow('admin');
router.get('/admin/users', admin, (_req, res) => res.json(all(`SELECT ${PUBLIC_FIELDS} FROM users ORDER BY role, login_id`).map(u => ({
  ...u,
  years: u.role === 'teacher' ? all('SELECT year FROM teacher_years WHERE teacher_id=? ORDER BY year', u.id).map(r => r.year) : undefined,
  children: u.role === 'parent' ? all('SELECT s.login_id FROM parent_links p JOIN users s ON s.id=p.student_id WHERE parent_id=?', u.id).map(r => r.login_id) : undefined,
}))));
router.post('/admin/users', admin, (req, res) => {
  const role = ['teacher', 'parent', 'gate'].includes(req.body.role) ? req.body.role : fail(400, 'Choose a role.');
  const loginId = text(req.body, 'login_id', { max: 30 });
  const password = String(req.body.password || '');
  if (password.length < 8) fail(400, 'Use a password with at least 8 characters.');
  if (get('SELECT 1 x FROM users WHERE login_id=?', loginId)) fail(409, 'That ID is already in use.');
  const name = text(req.body, 'name', { max: 80 });
  let child;
  if (role === 'parent') {
    child = get("SELECT id FROM users WHERE login_id=? AND role='student' AND status!='rejected'", text(req.body, 'child', { max: 30 }));
    if (!child) fail(404, 'No student with that registration number.');
  }
  const department = role === 'teacher' ? text(req.body, 'department', { max: 80 }) : null;
  const id = Number(run('INSERT INTO users (role,login_id,name,password_hash,department) VALUES (?,?,?,?,?)', role, loginId, name, bcrypt.hashSync(password, 10), department).lastInsertRowid);
  if (child) run('INSERT INTO parent_links VALUES (?,?)', id, child.id);
  if (role === 'teacher')
    for (const y of String(req.body.years || '').split(',').map(Number).filter(y => [1, 2, 3, 4].includes(y)))
      run('INSERT OR IGNORE INTO teacher_years VALUES (?,?)', id, y);
  res.status(201).json({ ok: true });
});
router.post('/admin/password', admin, (req, res) => {
  const password = String(req.body.password || '');
  if (password.length < 8) fail(400, 'Use a password with at least 8 characters.');
  const r = run('UPDATE users SET password_hash=? WHERE login_id=?', bcrypt.hashSync(password, 10), text(req.body, 'login_id', { max: 30 }));
  if (!r.changes) fail(404, 'No account with that ID.');
  res.json({ ok: true });
});
router.post('/admin/subjects', admin, (req, res) => {
  const code = text(req.body, 'code', { max: 20 }).toUpperCase();
  const semester = Number(req.body.semester), credits = Number(req.body.credits);
  if (!(semester >= 1 && semester <= 8) || !(credits >= 1 && credits <= 6)) fail(400, 'Check the semester and credits.');
  const teacher = get("SELECT id FROM users WHERE login_id=? AND role='teacher'", text(req.body, 'teacher_id', { max: 30 }));
  if (!teacher) fail(404, 'No teacher with that ID.');
  if (get('SELECT 1 x FROM subjects WHERE code=?', code)) fail(409, 'That subject code exists.');
  run('INSERT INTO subjects (code,name,department,year,semester,credits,teacher_id) VALUES (?,?,?,?,?,?,?)',
    code, text(req.body, 'name'), text(req.body, 'department'), Math.ceil(semester / 2), semester, credits, teacher.id);
  res.status(201).json({ ok: true });
});
router.post('/admin/timetable', admin, (req, res) => {
  const sub = get('SELECT id FROM subjects WHERE code=?', text(req.body, 'code', { max: 20 }).toUpperCase());
  if (!sub) fail(404, 'No subject with that code.');
  const weekday = Number(req.body.weekday);
  if (!(weekday >= 1 && weekday <= 6)) fail(400, 'Weekday is 1 (Monday) to 6 (Saturday).');
  const startTime = text(req.body, 'start_time', { max: 5 });
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(startTime)) fail(400, 'Choose a valid start time.');
  run('INSERT INTO timetable (subject_id,weekday,start_time,room) VALUES (?,?,?,?)', sub.id, weekday, startTime, text(req.body, 'room', { max: 30 }));
  res.status(201).json({ ok: true });
});
router.post('/admin/exams', admin, (req, res) => {
  const sub = get('SELECT id FROM subjects WHERE code=?', text(req.body, 'code', { max: 20 }).toUpperCase());
  if (!sub) fail(404, 'No subject with that code.');
  run('INSERT INTO exams (subject_id,name,date) VALUES (?,?,?)', sub.id, text(req.body, 'name', { max: 80 }), isoDate(req.body, 'date'));
  res.status(201).json({ ok: true });
});
