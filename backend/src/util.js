import { all, get, run } from './db.js';

const TZ = process.env.APP_TZ || 'Asia/Kolkata';
export const today = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: TZ });
export const nowTime = () => new Date().toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

// Read a required text field, trimmed and length-limited
export function text(body, key, { max = 200, optional = false } = {}) {
  const v = String(body?.[key] ?? '').trim();
  if (!v) { if (optional) return null; fail(400, `Please fill in ${key.replaceAll('_', ' ')}.`); }
  if (v.length > max) fail(400, `${key.replaceAll('_', ' ')} is too long.`);
  return v;
}
export function isoDate(body, key) {
  const v = text(body, key, { max: 10 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) fail(400, 'Please choose a valid date.');
  return v;
}
// Only allow web links, so a saved link can never run script
export function webLink(body, key, opts) {
  const v = text(body, key, { max: 500, ...opts });
  if (v && !/^https?:\/\//i.test(v)) fail(400, 'Links must start with http:// or https://');
  return v;
}

// Notify a student and every linked parent
export function notify(studentId, title, body, { parents = true } = {}) {
  const ids = [studentId, ...(parents ? all('SELECT parent_id id FROM parent_links WHERE student_id=?', studentId).map(r => r.id) : [])];
  for (const id of ids) {
    const prefix = id === studentId ? '' : `${get('SELECT name FROM users WHERE id=?', studentId).name}: `;
    run('INSERT INTO notifications (user_id,title,body) VALUES (?,?,?)', id, prefix + title, body);
  }
}
