import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_PATH = ':memory:';
process.env.DEMO_DATA = 'true';
const { app } = await import('../src/app.js');
const { seed } = await import('../src/seed.js');
const { attendancePlan } = await import('../src/growth.js');
const { today } = await import('../src/util.js');
seed();

const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;
test.after(() => server.close());

async function call(path, { token, body, method } = {}) {
  const res = await fetch(base + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const pdf = res.headers.get('content-type')?.includes('pdf');
  return { status: res.status, data: pdf ? Buffer.from(await res.arrayBuffer()) : await res.json() };
}
const login = async (login_id, password = 'eduflo123') => (await call('/auth/login', { body: { login_id, password } })).data;

test('75% attendance rule', () => {
  assert.deepEqual(attendancePlan(60, 100), { need: 60, canMiss: 0 });
  assert.deepEqual(attendancePlan(80, 100), { need: 0, canMiss: 6 });
  assert.deepEqual(attendancePlan(0, 0), { need: 0, canMiss: 0 });
});

test('register, approve by the right teacher, then sign in', async () => {
  const form = { registration_number: 'EF2025999', name: 'New Student', password: 'longpassword', department: 'Computer Science', year: 2, semester: 3 };
  assert.equal((await call('/auth/register', { body: form })).status, 201);
  assert.equal((await call('/auth/login', { body: { login_id: 'EF2025999', password: 'longpassword' } })).status, 403);
  const t1 = await login('T101'), t2 = await login('T102');
  const pending = (await call('/teacher/pending', { token: t1.token })).data;
  const row = pending.find(p => p.login_id === 'EF2025999');
  assert.ok(row);
  assert.equal((await call(`/teacher/pending/${row.id}`, { token: t2.token, body: { approve: true } })).status, 403);
  assert.equal((await call(`/teacher/pending/${row.id}`, { token: t1.token, body: { approve: true } })).status, 200);
  assert.ok((await login('EF2025999', 'longpassword')).token);
});

test('students and parents only see their own records', async () => {
  const a = await login('EF2025001'), b = await login('EF2025002'), p = await login('P101');
  assert.equal((await call(`/students/${b.user.id}/growth`, { token: a.token })).status, 403);
  assert.equal((await call(`/students/${a.user.id}/growth`, { token: p.token })).status, 200);
  assert.equal((await call(`/students/${b.user.id}/marks`, { token: p.token })).status, 403);
  assert.equal((await call(`/students/${a.user.id}/complaints`, { token: p.token })).status, 403);
  assert.equal((await call('/teacher/students', { token: a.token })).status, 403);
  assert.equal((await call('/admin/users', { token: a.token })).status, 403);
  assert.equal((await call(`/students/${a.user.id}/growth`)).status, 401);
});

test('rejected students can apply again, admin can reset passwords', async () => {
  const form = { registration_number: 'EF2025888', name: 'Retry', password: 'longpassword', department: 'Computer Science', year: 2, semester: 3 };
  await call('/auth/register', { body: form });
  const t = await login('T101');
  const row = (await call('/teacher/pending', { token: t.token })).data.find(p => p.login_id === 'EF2025888');
  await call(`/teacher/pending/${row.id}`, { token: t.token, body: { approve: false } });
  assert.equal((await call('/auth/register', { body: form })).status, 201);
  const a = await login('ADMIN');
  assert.equal((await call('/admin/password', { token: a.token, body: { login_id: 'P101', password: 'brandnewpass' } })).status, 200);
  assert.ok((await login('P101', 'brandnewpass')).token);
  await call('/admin/password', { token: a.token, body: { login_id: 'P101', password: 'eduflo123' } });
});

test('marks stay hidden as drafts, publish, and keep history', async () => {
  const t = await login('T101'), s = await login('EF2025001');
  const sub = (await call('/teacher/subjects', { token: t.token })).data.find(x => x.code === 'CS301');
  const body = score => ({ subject_id: sub.id, exam: 'I3', records: [{ registration_number: 'EF2025001', score }] });
  const seen = async () => (await call(`/students/${s.user.id}/marks`, { token: s.token })).data.subjects.find(x => x.code === 'CS301').I3;
  assert.equal((await call('/teacher/marks', { token: t.token, body: body(31) })).status, 400);
  await call('/teacher/marks', { token: t.token, body: body(21) });
  assert.equal(await seen(), null);
  await call('/teacher/marks', { token: t.token, body: { ...body(24), publish: true } });
  assert.equal(await seen(), 24);
  const { history } = (await call(`/teacher/marks?subject_id=${sub.id}&exam=I3`, { token: t.token })).data;
  assert.equal(history[0].old_score, 21);
  const other = await login('T102');
  assert.equal((await call('/teacher/marks', { token: other.token, body: body(10) })).status, 403);
});

test('marksheet and resume download as PDF', async () => {
  const s = await login('EF2025001');
  for (const path of ['marksheet.pdf?semester=2', 'resume.pdf']) {
    const r = await call(`/students/${s.user.id}/${path}`, { token: s.token });
    assert.equal(r.status, 200);
    assert.equal(r.data.subarray(0, 4).toString(), '%PDF');
  }
});

test('QR check-in and gate in/out', async () => {
  const t = await login('T101'), s = await login('EF2025001'), g = await login('GATE');
  const sub = (await call('/teacher/subjects', { token: t.token })).data.find(x => x.code === 'CS301');
  const { id } = (await call('/teacher/qr', { token: t.token, body: { subject_id: sub.id } })).data;
  const { code } = (await call(`/teacher/qr/${id}`, { token: t.token })).data;
  const wrong = code === '000000' ? '111111' : '000000';
  assert.equal((await call('/checkin', { token: s.token, body: { session_id: id, code: wrong } })).status, 400);
  assert.equal((await call('/checkin', { token: s.token, body: { session_id: id, code } })).status, 200);
  assert.equal((await call(`/teacher/qr/${id}/close`, { token: t.token, body: {} })).status, 200);
  const att = (await call(`/students/${s.user.id}/attendance?month=${today().slice(0, 7)}`, { token: s.token })).data;
  assert.ok(att.records.some(r => r.date === today() && r.status === 'P' && r.method === 'qr'));
  const one = (await call('/gate', { token: g.token, body: { registration_number: 'EF2025001' } })).data;
  const two = (await call('/gate', { token: g.token, body: { registration_number: 'EF2025001' } })).data;
  assert.deepEqual([one.direction, two.direction], ['IN', 'OUT']);
});

test('every main page of data loads', async () => {
  const s = await login('EF2025001'), t = await login('T101'), a = await login('ADMIN'), p = await login('P101');
  for (const x of ['profile', 'growth', 'plan', 'attendance', 'gate', 'marks', 'complaints', 'activities', 'requests', 'assignments', 'schedule', 'resources', 'mentor'])
    assert.equal((await call(`/students/${s.user.id}/${x}`, { token: s.token })).status, 200, x);
  for (const x of ['/notices', '/notifications', '/events', '/forum', '/checkin']) assert.equal((await call(x, { token: s.token })).status, 200, x);
  for (const x of ['subjects', 'pending', 'students', 'inbox', 'assignments']) assert.equal((await call(`/teacher/${x}`, { token: t.token })).status, 200, x);
  assert.equal((await call('/admin/users', { token: a.token })).status, 200);
  assert.equal((await call('/children', { token: p.token })).data.length, 1);
});

test('validation and edge cases for admin, target sgpa, notices, and badges', async () => {
  const a = await login('ADMIN'), s = await login('EF2025001'), t = await login('T101');
  assert.equal((await call('/admin/timetable', { token: a.token, body: { code: 'cs301', weekday: 6, start_time: '11:00', room: 'Lab 1' } })).status, 201);
  assert.equal((await call('/admin/timetable', { token: a.token, body: { code: 'cs301', weekday: 6, start_time: '99:99', room: 'Lab 1' } })).status, 400);
  assert.equal((await call('/admin/exams', { token: a.token, body: { code: 'cs301', name: 'Quiz', date: '2026-12-20' } })).status, 201);
  assert.equal((await call(`/students/${s.user.id}/target`, { token: s.token, method: 'PUT', body: { target_sgpa: '' } })).status, 400);
  assert.equal((await call(`/students/${s.user.id}/target`, { token: s.token, method: 'PUT', body: { target_sgpa: 9.0 } })).status, 200);
  assert.equal((await call('/teacher/notices', { token: t.token, body: { title: 'Test', body: 'Hello', year: 9 } })).status, 400);
});
