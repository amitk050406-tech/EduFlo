// Records of one student. Used by the student, their parents and teachers.
import { Router } from 'express';
import { all, get, run } from '../db.js';
import { allow, studentFor } from '../auth.js';
import { growthFor, marksFor, attendanceSummary, studyPlan } from '../growth.js';
import { marksheetPdf, resumePdf } from '../pdf.js';
import { fail, text, isoDate, webLink, today } from '../util.js';

export const router = Router();
const student = req => studentFor(req.user, req.params.id);
// Only the student can create their own records
const self = req => { const s = student(req); if (req.user.id !== s.id) fail(403, 'Only the student can do this.'); return s; };

router.get('/:id/profile', (req, res) => {
  const s = student(req);
  const mentor = s.mentor_id ? get('SELECT id,name,email,phone FROM users WHERE id=?', s.mentor_id) : null;
  res.json({ ...s, mentor });
});
router.get('/:id/growth', (req, res) => res.json(growthFor(student(req).id)));
router.get('/:id/plan', (req, res) => res.json(studyPlan(student(req).id)));

router.put('/:id/target', (req, res) => {
  const s = self(req);
  const raw = req.body.target_sgpa;
  const t = Number(raw);
  if (raw === '' || raw === null || raw === undefined || !Number.isFinite(t) || t < 0 || t > 10)
    fail(400, 'Target SGPA must be between 0 and 10.');
  run('UPDATE users SET target_sgpa=? WHERE id=?', t, s.id);
  res.json({ ok: true });
});

router.get('/:id/attendance', (req, res) => {
  const s = student(req);
  const month = /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : today().slice(0, 7);
  const records = all(`SELECT a.date, a.status, a.method, sub.name subject FROM attendance a
    JOIN subjects sub ON sub.id=a.subject_id WHERE a.student_id=? AND a.date LIKE ? ORDER BY a.date, sub.code`, s.id, `${month}-%`);
  const gate = all('SELECT date, time, direction FROM gate_logs WHERE student_id=? AND date LIKE ? ORDER BY date, time', s.id, `${month}-%`);
  res.json({ month, records, gate, summary: attendanceSummary(s.id) });
});

router.get('/:id/gate', (req, res) => {
  const s = student(req);
  const count = (dir, like) => get('SELECT COUNT(*) n FROM gate_logs WHERE student_id=? AND direction=? AND date LIKE ?', s.id, dir, like).n;
  const d = today(), m = `${d.slice(0, 7)}-%`;
  res.json({
    today: { in: count('IN', d), out: count('OUT', d) },
    month: { in: count('IN', m), out: count('OUT', m) },
    recent: all('SELECT date,time,direction FROM gate_logs WHERE student_id=? ORDER BY date DESC, time DESC, id DESC LIMIT 30', s.id),
  });
});

const semesterOf = (req, s) => {
  const n = Number(req.query.semester || s.semester);
  if (!(Number.isInteger(n) && n >= 1 && n <= 8)) fail(400, 'Choose a semester from 1 to 8.');
  return n;
};
router.get('/:id/marks', (req, res) => { const s = student(req); res.json(marksFor(s.id, semesterOf(req, s))); });
router.get('/:id/marksheet.pdf', (req, res) => {
  const s = student(req);
  const result = marksFor(s.id, semesterOf(req, s));
  if (!result.subjects.some(x => x.I1 != null || x.SEM != null)) fail(404, 'No published marks for this semester yet.');
  marksheetPdf(res, s, result);
});

// Complaints are private between the student and staff (parents cannot read them)
const notParent = req => {
  if (req.user.role === 'parent') fail(403, 'Complaints are private to the student.');
  if (req.user.role === 'teacher' && student(req).department !== req.user.department) fail(403, 'Complaints are private to the department.');
};
router.get('/:id/complaints', (req, res) => {
  notParent(req);
  const s = student(req);
  const list = all('SELECT * FROM complaints WHERE student_id=? ORDER BY id DESC', s.id);
  for (const c of list) c.replies = all(`SELECT r.body, r.created_at, u.name, u.role FROM complaint_replies r
    JOIN users u ON u.id=r.user_id WHERE complaint_id=? ORDER BY r.id`, c.id);
  res.json(list);
});
router.post('/:id/complaints', (req, res) => {
  const s = self(req);
  run('INSERT INTO complaints (student_id,category,title,body) VALUES (?,?,?,?)', s.id,
    text(req.body, 'category', { max: 40 }), text(req.body, 'title', { max: 120 }), text(req.body, 'body', { max: 2000 }));
  res.status(201).json({ ok: true });
});

router.get('/:id/activities', (req, res) => res.json(all('SELECT * FROM activities WHERE student_id=? ORDER BY date DESC', student(req).id)));
router.post('/:id/activities', (req, res) => {
  const s = self(req);
  run('INSERT INTO activities (student_id,type,title,details,date,link) VALUES (?,?,?,?,?,?)', s.id,
    text(req.body, 'type', { max: 40 }), text(req.body, 'title', { max: 120 }), text(req.body, 'details', { max: 500, optional: true }),
    isoDate(req.body, 'date'), webLink(req.body, 'link', { optional: true }));
  res.status(201).json({ ok: true });
});
router.get('/:id/resume.pdf', (req, res) => {
  const s = student(req);
  resumePdf(res, s, all('SELECT * FROM activities WHERE student_id=? AND verified=1 ORDER BY type, date DESC', s.id), growthFor(s.id).sgpas);
});

router.get('/:id/requests', (req, res) => res.json(all('SELECT * FROM requests WHERE student_id=? ORDER BY id DESC', student(req).id)));
router.post('/:id/requests', (req, res) => {
  const s = self(req);
  const type = req.body.type === 'gatepass' ? 'gatepass' : 'leave';
  const from = isoDate(req.body, 'from_date');
  const to = type === 'gatepass' ? from : isoDate(req.body, 'to_date');
  if (to < from) fail(400, 'The end date is before the start date.');
  run('INSERT INTO requests (student_id,type,from_date,to_date,reason) VALUES (?,?,?,?,?)', s.id, type, from, to, text(req.body, 'reason', { max: 500 }));
  res.status(201).json({ ok: true });
});

router.get('/:id/assignments', (req, res) => {
  const s = student(req);
  res.json(all(`SELECT a.*, sub.name subject, x.content, x.submitted_at, x.grade, x.feedback FROM assignments a
    JOIN subjects sub ON sub.id=a.subject_id LEFT JOIN submissions x ON x.assignment_id=a.id AND x.student_id=?
    WHERE sub.department=? AND sub.semester=? ORDER BY a.due_date DESC`, s.id, s.department, s.semester));
});
router.post('/:id/assignments/:aid', (req, res) => {
  const s = self(req);
  const a = get(`SELECT a.id FROM assignments a JOIN subjects sub ON sub.id=a.subject_id
    WHERE a.id=? AND sub.department=? AND sub.semester=?`, Number(req.params.aid), s.department, s.semester);
  if (!a) fail(404, 'Assignment not found.');
  run(`INSERT INTO submissions (assignment_id,student_id,content) VALUES (?,?,?)
    ON CONFLICT(assignment_id,student_id) DO UPDATE SET content=excluded.content, submitted_at=CURRENT_TIMESTAMP`,
    a.id, s.id, text(req.body, 'content', { max: 5000 }));
  res.json({ ok: true });
});

router.get('/:id/schedule', (req, res) => {
  const s = student(req);
  res.json({
    timetable: all(`SELECT t.weekday, t.start_time, t.room, sub.name subject FROM timetable t JOIN subjects sub ON sub.id=t.subject_id
      WHERE sub.department=? AND sub.semester=? ORDER BY t.weekday, t.start_time`, s.department, s.semester),
    exams: all(`SELECT e.name, e.date, sub.name subject FROM exams e JOIN subjects sub ON sub.id=e.subject_id
      WHERE sub.department=? AND sub.semester=? AND e.date>=? ORDER BY e.date`, s.department, s.semester, today()),
  });
});
router.get('/:id/resources', (req, res) => {
  const s = student(req);
  res.json(all(`SELECT r.kind, r.title, r.url, sub.name subject FROM resources r JOIN subjects sub ON sub.id=r.subject_id
    WHERE sub.department=? AND sub.semester=? ORDER BY sub.code`, s.department, s.semester));
});

router.get('/:id/mentor', (req, res) => {
  const s = student(req);
  res.json({
    mentor: s.mentor_id ? get('SELECT name,email,phone FROM users WHERE id=?', s.mentor_id) : null,
    notes: all(`SELECT n.note, n.created_at, u.name FROM mentor_notes n JOIN users u ON u.id=n.teacher_id WHERE student_id=? ORDER BY n.id DESC`, s.id),
    meetings: all(`SELECT m.*, u.name requester FROM meetings m JOIN users u ON u.id=m.requested_by WHERE student_id=? ORDER BY m.id DESC`, s.id),
  });
});
router.post('/:id/meetings', allow('student', 'parent'), (req, res) => {
  const s = student(req);
  if (!s.mentor_id) fail(400, 'No mentor has been assigned yet.');
  run('INSERT INTO meetings (student_id,teacher_id,requested_by,topic,preferred_date) VALUES (?,?,?,?,?)',
    s.id, s.mentor_id, req.user.id, text(req.body, 'topic', { max: 200 }), isoDate(req.body, 'preferred_date'));
  res.status(201).json({ ok: true });
});
