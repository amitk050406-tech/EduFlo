// Demo data. All people and records here are made up.
import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { db, all, get, run, transaction } from './db.js';
import { today } from './util.js';

export const DEMO_PASSWORD = 'eduflo123';

export function seed() {
  if (process.env.DEMO_DATA === 'false') {
    const pw = process.env.ADMIN_PASSWORD;
    if (!pw || pw.length < 8) throw new Error('Set ADMIN_PASSWORD (8+ characters) in backend/.env');
    run("INSERT INTO users (role,login_id,name,password_hash) VALUES ('admin','ADMIN','Administrator',?)", bcrypt.hashSync(pw, 10));
    return;
  }
  const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
  const CSE = 'Computer Science';
  const user = (role, login, name, extra = {}) => {
    const row = { role, login_id: login, name, password_hash: hash, ...extra };
    const keys = Object.keys(row);
    return Number(run(`INSERT INTO users (${keys}) VALUES (${keys.map(() => '?')})`, ...Object.values(row)).lastInsertRowid);
  };
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return today(d); };
  // Repeatable pseudo-random numbers
  let x = 7;
  const rnd = () => ((x = (x * 48271) % 2147483647) / 2147483647);

  transaction(() => {
    user('admin', 'ADMIN', 'Admin Office');
    user('gate', 'GATE', 'Main Gate Desk');
    const meera = user('teacher', 'T101', 'Dr. Meera Iyer', { department: CSE, email: 'meera@example.edu' });
    const arjun = user('teacher', 'T102', 'Prof. Arjun Rao', { department: CSE, email: 'arjun@example.edu' });
    for (const [t, y] of [[meera, 1], [meera, 2], [arjun, 3], [arjun, 4]]) run('INSERT INTO teacher_years VALUES (?,?)', t, y);

    const subject = (code, name, sem, teacher, credits = 4) =>
      Number(run('INSERT INTO subjects (code,name,department,year,semester,credits,teacher_id) VALUES (?,?,?,?,?,?,?)', code, name, CSE, Math.ceil(sem / 2), sem, credits, teacher).lastInsertRowid);
    const prev = [subject('CS201', 'Programming in C', 2, meera), subject('CS202', 'Digital Logic', 2, arjun), subject('MA201', 'Discrete Mathematics', 2, arjun, 3)];
    const cur = [subject('CS301', 'Data Structures', 3, meera), subject('CS302', 'Database Systems', 3, meera), subject('CS303', 'Computer Organisation', 3, arjun), subject('MA301', 'Probability and Statistics', 3, arjun, 3)];

    const people = [['EF2025001', 'Aarav Sharma', 0.9, 0.78], ['EF2025002', 'Diya Patel', 0.96, 0.9], ['EF2025003', 'Kabir Singh', 0.64, 0.52], ['EF2025004', 'Ananya Das', 0.84, 0.7], ['EF2025005', 'Rohan Verma', 0.78, 0.6]];
    const students = people.map(([reg, name, att, skill]) => ({
      att, skill, id: user('student', reg, name, { department: CSE, year: 2, semester: 3, mentor_id: meera, email: `${reg.toLowerCase()}@example.edu`, target_sgpa: 8.5 }),
    }));
    user('student', 'EF2025006', 'Ishita Nair', { status: 'pending', department: CSE, year: 2, semester: 3 });
    const parent = user('parent', 'P101', 'Sunita Sharma');
    run('INSERT INTO parent_links VALUES (?,?)', parent, students[0].id);

    const mark = (sid, sub, exam, score, max, by) =>
      run('INSERT INTO marks (student_id,subject_id,exam,score,max,published,updated_by) VALUES (?,?,?,?,?,1,?)', sid, sub, exam, score, max, by);
    const around = (skill, max) => Math.max(0, Math.min(max, Math.round(max * (skill + (rnd() - 0.5) * 0.18))));
    for (const s of students) {
      for (const sub of prev) {
        for (const e of ['I1', 'I2', 'I3']) mark(s.id, sub, e, around(s.skill, 30), 30, meera);
        mark(s.id, sub, 'SEM', around(s.skill, 70), 70, meera);
      }
      cur.forEach((sub, i) => {
        const first = around(s.skill, 30);
        mark(s.id, sub, 'I1', first, 30, meera);
        // The first demo student slips in one subject, so alerts have something to show
        mark(s.id, sub, 'I2', i === 2 && s === students[0] ? Math.max(0, first - 8) : Math.min(30, first + 2), 30, meera);
      });
    }

    // Four months of attendance, Monday to Friday
    for (let n = -120; n < 0; n++) {
      const date = day(n), wd = new Date(`${date}T12:00:00Z`).getUTCDay();
      if (wd === 0 || wd === 6) continue;
      for (const s of students) {
        let came = false;
        cur.forEach((sub, i) => {
          if ((wd + i) % 4 === 0) return;
          const present = rnd() < (s === students[0] && i === 2 ? 0.68 : s.att);
          came ||= present;
          run('INSERT INTO attendance (student_id,subject_id,date,status,marked_by) VALUES (?,?,?,?,?)', s.id, sub, date, present ? 'P' : 'A', meera);
        });
        if (came) {
          run("INSERT INTO gate_logs (student_id,direction,date,time) VALUES (?,'IN',?,?)", s.id, date, `08:${String(40 + Math.floor(rnd() * 19)).padStart(2, '0')}`);
          run("INSERT INTO gate_logs (student_id,direction,date,time) VALUES (?,'OUT',?,?)", s.id, date, `16:${String(5 + Math.floor(rnd() * 50)).padStart(2, '0')}`);
        }
      }
    }

    const first = students[0].id;
    for (const [type, title, details, ago, ok] of [
      ['Project', 'Library seat booking app', 'Built with React and Node.js in a team of three.', -40, 1],
      ['Certificate', 'Python for Data Analysis', 'Online course, 30 hours.', -75, 1],
      ['Sports', 'Inter-department cricket', 'Played as all-rounder.', -20, 0]])
      run('INSERT INTO activities (student_id,type,title,details,date,verified) VALUES (?,?,?,?,?,?)', first, type, title, details, day(ago), ok);

    const c = Number(run("INSERT INTO complaints (student_id,category,title,body,status) VALUES (?,'Facilities','Projector in room 204 flickers','It switches off during lectures.','In Review')", first).lastInsertRowid);
    run('INSERT INTO complaint_replies (complaint_id,user_id,body) VALUES (?,?,?)', c, meera, 'Reported to maintenance. A technician will visit this week.');
    run("INSERT INTO requests (student_id,type,from_date,to_date,reason) VALUES (?,'leave',?,?,'Family function')", first, day(6), day(7));
    run('INSERT INTO mentor_notes (student_id,teacher_id,note) VALUES (?,?,?)', first, meera, 'Good work on the project. Give Computer Organisation two extra hours a week.');

    run('INSERT INTO notices (title,body,author_id) VALUES (?,?,?)', 'Library open till 9 pm', 'The reading hall stays open late during the exam period.', meera);
    run('INSERT INTO notices (title,body,department,year,author_id) VALUES (?,?,?,?,?)', 'Internal 3 timetable is out', 'Check the exam countdown on your home screen.', CSE, 2, meera);
    cur.forEach((sub, i) => {
      run('INSERT INTO exams (subject_id,name,date) VALUES (?,?,?)', sub, 'Internal 3', day(9 + i * 2));
      for (const wd of [1, 2, 3, 4, 5].filter(w => (w + i) % 4 !== 0))
        run('INSERT INTO timetable (subject_id,weekday,start_time,room) VALUES (?,?,?,?)', sub, wd, `${String(9 + i).padStart(2, '0')}:00`, `Room ${201 + i}`);
    });
    run('INSERT INTO assignments (subject_id,title,details,due_date,created_by) VALUES (?,?,?,?,?)', cur[0], 'Linked list exercises', 'Write insert, delete and reverse. Share a link to your code.', day(4), meera);
    run('INSERT INTO assignments (subject_id,title,details,due_date,created_by) VALUES (?,?,?,?,?)', cur[1], 'ER diagram for a library', 'Describe entities, keys and relationships.', day(8), meera);
    run("INSERT INTO resources (subject_id,kind,title,url) VALUES (?,'notes','SQL tutorial','https://www.sqlite.org/lang.html')", cur[1]);
    run("INSERT INTO resources (subject_id,kind,title,url) VALUES (?,'paper','Sample previous year paper (replace this link)','https://example.edu/papers/cs301.pdf')", cur[0]);
    for (const [title, club, ago, venue, details] of [
      ['24-hour hackathon', 'Coding Club', 12, 'Lab 3', 'Teams of up to four.'],
      ['Open mic evening', 'Cultural Club', 18, 'Auditorium', 'Poetry, music and comedy.'],
      ['Tree plantation drive', 'Eco Club', 24, 'North lawn', 'Saplings and gloves provided.']])
      run('INSERT INTO events (title,club,date,venue,details) VALUES (?,?,?,?,?)', title, club, day(ago), venue, details);
    const q = Number(run('INSERT INTO posts (user_id,title,body) VALUES (?,?,?)', students[1].id, 'Best way to practise normalisation?', 'I mix up 2NF and 3NF. Any tips?').lastInsertRowid);
    run('INSERT INTO posts (user_id,parent_id,body) VALUES (?,?,?)', meera, q, 'List the functional dependencies first, then check each form in order.');
    run('INSERT INTO notifications (user_id,title,body) VALUES (?,?,?)', first, 'Welcome to EduFlo', 'Your home screen shows what to do next.');
  });
}

// "npm run seed" wipes the database and loads fresh demo data
if (import.meta.url === pathToFileURL(process.argv[1] || '').href && process.argv.includes('--reset')) {
  db.exec('PRAGMA foreign_keys = OFF');
  for (const { name } of all("SELECT name FROM sqlite_master WHERE type='table'")) db.exec(`DELETE FROM ${name}`);
  db.exec('PRAGMA foreign_keys = ON');
  seed();
  console.log('Demo data loaded.', get('SELECT COUNT(*) n FROM users').n, 'accounts.');
}
