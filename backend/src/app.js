import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { requireAuth } from './auth.js';
import { all } from './db.js';
import { router as auth } from './routes/auth.js';
import { router as student } from './routes/student.js';
import { router as teacher } from './routes/teacher.js';
import { router as common } from './routes/common.js';

export const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
  next();
});
app.use(express.json({ limit: '200kb' }));
app.use((req, _res, next) => { req.body ??= {}; next(); });

app.get('/api/departments', (_req, res) => res.json(all(
  "SELECT department FROM subjects UNION SELECT department FROM users WHERE role='teacher' AND department IS NOT NULL ORDER BY 1").map(r => r.department)));
app.use('/api/auth', auth);
app.use('/api/students', requireAuth, student);
app.use('/api/teacher', requireAuth, teacher);
app.use('/api', requireAuth, common);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

// In production the same server also serves the built website
const dist = fileURLToPath(new URL('../../frontend/dist', import.meta.url));
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => (req.method === 'GET' ? res.sendFile('index.html', { root: dist }) : next()));
}

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : err.message });
});
