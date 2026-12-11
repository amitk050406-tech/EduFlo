import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { get, run } from '../db.js';
import { sign, requireAuth, PUBLIC_FIELDS } from '../auth.js';
import { fail, text } from '../util.js';

export const router = Router();

// Slow down password guessing: 10 failed tries per account+address in 15 minutes
const failures = new Map();
const WINDOW = 15 * 60 * 1000;

router.post('/register', (req, res) => {
  const regNo = text(req.body, 'registration_number', { max: 30 }).toUpperCase();
  const name = text(req.body, 'name', { max: 80 });
  const password = String(req.body.password || '');
  if (password.length < 8) fail(400, 'Use a password with at least 8 characters.');
  const department = text(req.body, 'department', { max: 80 });
  const year = Number(req.body.year), semester = Number(req.body.semester);
  if (![1, 2, 3, 4].includes(year) || ![year * 2 - 1, year * 2].includes(semester)) fail(400, 'Choose a semester that matches your year.');
  if (!get('SELECT 1 x FROM subjects WHERE department=?', department) && !get("SELECT 1 x FROM users WHERE role='teacher' AND department=?", department))
    fail(400, 'Choose a department from the list.');
  const existing = get('SELECT role, status FROM users WHERE login_id=?', regNo);
  if (existing && !(existing.role === 'student' && existing.status === 'rejected')) fail(409, 'An account with this registration number already exists.');
  // A rejected request can be sent again
  if (existing) run('DELETE FROM users WHERE login_id=?', regNo);
  run(`INSERT INTO users (role,login_id,name,password_hash,status,department,year,semester,phone,email)
       VALUES ('student',?,?,?,'pending',?,?,?,?,?)`, regNo, name, bcrypt.hashSync(password, 10), department, year, semester,
    text(req.body, 'phone', { max: 20, optional: true }), text(req.body, 'email', { max: 120, optional: true }));
  res.status(201).json({ message: 'Account created. You can sign in after your teacher approves it.' });
});

router.post('/login', (req, res) => {
  const loginId = text(req.body, 'login_id', { max: 30 });
  const key = `${req.ip}|${loginId.toLowerCase()}`;
  const f = failures.get(key);
  if (f && f.count >= 10 && Date.now() - f.since < WINDOW) fail(429, 'Too many attempts. Try again in 15 minutes.');
  const user = get('SELECT * FROM users WHERE login_id=?', loginId);
  if (!user || !bcrypt.compareSync(String(req.body.password || ''), user.password_hash)) {
    const cur = f && Date.now() - f.since < WINDOW ? f : { count: 0, since: Date.now() };
    cur.count++; failures.set(key, cur);
    fail(401, 'The ID or password is not correct.');
  }
  if (user.status === 'pending') fail(403, 'Your account is waiting for teacher approval.');
  if (user.status === 'rejected') fail(403, 'Your account was not approved. Please contact your department.');
  failures.delete(key);
  res.json({ token: sign(user), user: get(`SELECT ${PUBLIC_FIELDS} FROM users WHERE id=?`, user.id) });
});

router.get('/me', requireAuth, (req, res) => res.json(req.user));

router.post('/password', requireAuth, (req, res) => {
  const row = get('SELECT password_hash FROM users WHERE id=?', req.user.id);
  if (!bcrypt.compareSync(String(req.body.current || ''), row.password_hash)) fail(400, 'Current password is not correct.');
  const next = String(req.body.next || '');
  if (next.length < 8) fail(400, 'Use a password with at least 8 characters.');
  run('UPDATE users SET password_hash=? WHERE id=?', bcrypt.hashSync(next, 10), req.user.id);
  res.json({ ok: true });
});
