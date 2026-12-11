// All growth rules live here. Change these numbers to match your university.
import { all, get } from './db.js';
import { today } from './util.js';

export const MIN_ATTENDANCE = 75;
export const EXAM_MAX = { I1: 30, I2: 30, I3: 30, SEM: 70 };

export const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

// How many classes to attend (or can miss) to stay at 75%
export function attendancePlan(present, total) {
  const m = MIN_ATTENDANCE;
  const need = Math.max(0, Math.ceil((m * total - 100 * present) / (100 - m)));
  const canMiss = need ? 0 : Math.max(0, Math.floor((100 * present - m * total) / m));
  return { need, canMiss };
}

export function gradeFor(total) {
  const bands = [[90, 'O', 10], [80, 'A+', 9], [70, 'A', 8], [60, 'B+', 7], [50, 'B', 6], [40, 'C', 5]];
  const hit = bands.find(([min]) => total >= min);
  return hit ? { grade: hit[1], points: hit[2] } : { grade: 'F', points: 0 };
}

// Result = best two internals averaged (out of 30) + semester exam (out of 70)
export function marksFor(studentId, semester, includeDrafts = false) {
  const subjects = all(`SELECT s.id, s.code, s.name, s.credits FROM subjects s, users u
    WHERE u.id=? AND s.department=u.department AND s.semester=? ORDER BY s.code`, studentId, semester);
  const rows = all(`SELECT * FROM marks WHERE student_id=? ${includeDrafts ? '' : 'AND published=1'}`, studentId);
  let points = 0, credits = 0, complete = subjects.length > 0;
  const list = subjects.map(sub => {
    const m = Object.fromEntries(rows.filter(r => r.subject_id === sub.id).map(r => [r.exam, r.score]));
    const internals = ['I1', 'I2', 'I3'].map(k => m[k]).filter(v => v != null).sort((a, b) => b - a);
    let total = null, grade = null;
    if (m.SEM != null && internals.length >= 2) {
      total = Math.round((internals[0] + internals[1]) / 2 + m.SEM);
      const g = gradeFor(total);
      grade = g.grade; points += g.points * sub.credits; credits += sub.credits;
    } else complete = false;
    return { ...sub, I1: m.I1 ?? null, I2: m.I2 ?? null, I3: m.I3 ?? null, SEM: m.SEM ?? null, total, grade };
  });
  return { semester, subjects: list, sgpa: complete && credits ? Math.round((points / credits) * 100) / 100 : null };
}

export function attendanceSummary(studentId) {
  const s = get('SELECT department, semester FROM users WHERE id=?', studentId);
  const subjects = all(`SELECT sub.id, sub.code, sub.name,
      COUNT(a.id) total, COALESCE(SUM(a.status='P'),0) present
    FROM subjects sub LEFT JOIN attendance a ON a.subject_id=sub.id AND a.student_id=?
    WHERE sub.department=? AND sub.semester=? GROUP BY sub.id ORDER BY sub.code`, studentId, s.department, s.semester);
  const total = subjects.reduce((n, r) => n + r.total, 0);
  const present = subjects.reduce((n, r) => n + r.present, 0);
  return {
    total, present, percent: pct(present, total), ...attendancePlan(present, total),
    subjects: subjects.map(r => ({ ...r, percent: pct(r.present, r.total), ...attendancePlan(r.present, r.total) })),
  };
}

export function growthFor(studentId) {
  const student = get('SELECT * FROM users WHERE id=?', studentId);
  const att = attendanceSummary(studentId);
  const current = marksFor(studentId, student.semester);

  // Average percentage in each internal of this semester
  const trend = ['I1', 'I2', 'I3'].map(exam => {
    const scores = current.subjects.map(s => s[exam]).filter(v => v != null);
    return { exam, percent: scores.length ? pct(scores.reduce((a, b) => a + b, 0), scores.length * EXAM_MAX[exam]) : null };
  });
  const scored = current.subjects.flatMap(s => ['I1', 'I2', 'I3'].map(e => s[e]).filter(v => v != null));
  const marksPercent = scored.length ? pct(scored.reduce((a, b) => a + b, 0), scored.length * 30) : null;

  const verified = get('SELECT COUNT(*) n FROM activities WHERE student_id=? AND verified=1', studentId).n;
  const activityScore = Math.min(100, verified * 20);

  // Score uses only what exists: 40 attendance, 40 marks, 20 activities
  const parts = [[att.total ? att.percent : null, 40], [marksPercent, 40], [activityScore, 20]].filter(p => p[0] != null);
  const score = Math.round(parts.reduce((n, [v, w]) => n + v * w, 0) / parts.reduce((n, [, w]) => n + w, 0));

  const weak = current.subjects.flatMap(s => {
    const seen = ['I1', 'I2', 'I3'].filter(e => s[e] != null).map(e => s[e]);
    if (!seen.length) return [];
    const last = seen.at(-1), prev = seen.at(-2);
    if (prev != null && prev - last >= 4) return [{ id: s.id, name: s.name, reason: `Dropped from ${prev} to ${last} out of 30`, percent: pct(last, 30) }];
    if (last < 15) return [{ id: s.id, name: s.name, reason: `Latest internal is ${last} out of 30`, percent: pct(last, 30) }];
    return [];
  }).sort((a, b) => a.percent - b.percent);

  const actions = [];
  for (const s of att.subjects.filter(s => s.need > 0).sort((a, b) => b.need - a.need).slice(0, 2))
    actions.push({ title: `Attend the next ${s.need} ${s.name} classes`, why: `You are at ${s.percent}%. The minimum is ${MIN_ATTENDANCE}%.`, link: 'attendance' });
  if (weak[0]) actions.push({ title: `Revise ${weak[0].name}`, why: weak[0].reason, link: 'plan' });
  const pending = get(`SELECT a.title, a.due_date FROM assignments a JOIN subjects s ON s.id=a.subject_id
    WHERE s.department=? AND s.semester=? AND a.due_date>=? AND NOT EXISTS
    (SELECT 1 FROM submissions x WHERE x.assignment_id=a.id AND x.student_id=?) ORDER BY a.due_date LIMIT 1`,
    student.department, student.semester, today(), studentId);
  if (pending) actions.push({ title: `Submit "${pending.title}"`, why: `Due on ${pending.due_date}`, link: 'assignments' });
  if (verified < 5) actions.push({ title: 'Add an activity or certificate', why: 'Verified activities raise your score and fill your resume.', link: 'portfolio' });

  // Attendance streak: most recent class days with no absence
  const days = all(`SELECT date, SUM(status='A') absent FROM attendance WHERE student_id=? GROUP BY date ORDER BY date DESC`, studentId);
  let streak = 0;
  for (const d of days) { if (d.absent) break; streak++; }

  const improved =
    (trend[0].percent != null && trend[1].percent != null && trend[1].percent > trend[0].percent) ||
    (trend[1].percent != null && trend[2].percent != null && trend[2].percent > trend[1].percent);
  const events = get('SELECT COUNT(*) n FROM event_signups WHERE student_id=?', studentId).n;
  const badges = [
    { name: '5-day streak', hint: 'Attend every class for 5 days', earned: streak >= 5 },
    { name: 'Above 75%', hint: 'Keep overall attendance above 75%', earned: att.total > 0 && att.percent >= 75 },
    { name: 'Improver', hint: 'Raise your internal average', earned: improved },
    { name: 'All-rounder', hint: 'Get 3 activities verified', earned: verified >= 3 },
    { name: 'Joiner', hint: 'Sign up for a campus event', earned: events > 0 },
  ];

  const sgpas = [];
  for (let sem = 1; sem < student.semester; sem++) {
    const r = marksFor(studentId, sem);
    if (r.sgpa != null) sgpas.push({ semester: sem, sgpa: r.sgpa });
  }

  return {
    score, parts: { attendance: att.total ? att.percent : null, marks: marksPercent, activities: activityScore },
    attendance: att, trend, weak, actions: actions.slice(0, 4), badges, streak, sgpas, targetSgpa: student.target_sgpa,
  };
}

// A simple rule-based study plan: weakest subjects get the most days
export function studyPlan(studentId) {
  const s = get('SELECT department, semester FROM users WHERE id=?', studentId);
  const marks = marksFor(studentId, s.semester).subjects.map(sub => {
    const seen = [sub.I1, sub.I2, sub.I3].filter(v => v != null);
    const exam = get('SELECT date, name FROM exams WHERE subject_id=? AND date>=? ORDER BY date LIMIT 1', sub.id, today());
    return { name: sub.name, percent: seen.length ? pct(seen.at(-1), 30) : 50, exam: exam || null };
  }).sort((a, b) => a.percent - b.percent);
  if (!marks.length) return { focus: [], week: [] };
  const slots = [0, 1, 0, 2, 1, 0].map(i => marks[Math.min(i, marks.length - 1)]);
  const tasks = ['Re-read class notes', 'Solve a previous year paper', 'Practise 10 problems', 'Make a one-page summary', 'Ask your teacher about doubts', 'Take a timed self-test'];
  const week = slots.map((sub, i) => ({ day: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][i], subject: sub.name, task: tasks[i], minutes: sub.percent < 50 ? 90 : 60 }));
  return { focus: marks.slice(0, 3), week };
}
