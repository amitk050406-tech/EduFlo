import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { get } from './db.js';
import { dbPath } from './db.js';
import { fail } from './util.js';

function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (dbPath === ':memory:') return randomBytes(32).toString('hex');
  const file = join(dirname(dbPath), '.jwt-secret');
  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 });
  return readFileSync(file, 'utf8');
}
const SECRET = loadSecret();

export const sign = user => jwt.sign({ id: user.id }, SECRET, { expiresIn: '7d' });

export const PUBLIC_FIELDS = 'id,role,login_id,name,status,department,year,semester,phone,email,mentor_id,target_sgpa';

export function requireAuth(req, _res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  let payload;
  try { payload = jwt.verify(token, SECRET); } catch { fail(401, 'Please sign in again.'); }
  const user = get(`SELECT ${PUBLIC_FIELDS} FROM users WHERE id=?`, payload.id);
  if (!user || user.status !== 'active') fail(401, 'This account is not active.');
  req.user = user;
  next();
}
export const allow = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) fail(403, 'You do not have access to this.');
  next();
};

// The one rule for who may see a student's records
export function studentFor(user, id) {
  const sid = Number(id);
  const ok =
    (user.role === 'student' && user.id === sid) ||
    user.role === 'teacher' || user.role === 'admin' ||
    (user.role === 'parent' && get('SELECT 1 x FROM parent_links WHERE parent_id=? AND student_id=?', user.id, sid));
  if (!ok) fail(403, 'You do not have access to this student.');
  const s = get(`SELECT ${PUBLIC_FIELDS} FROM users WHERE id=? AND role='student'`, sid);
  if (!s) fail(404, 'Student not found.');
  return s;
}
