# EduFlo

A student growth website and installable app for students, teachers and parents.

**Stack:** React (Vite), Node.js (Express), SQL (SQLite), REST API, JWT login.

## Run it on your computer

1. Install **Node.js 22.13 or newer** from https://nodejs.org
2. Unzip, open a terminal inside the `eduflo` folder and run:

```bash
npm run setup    # downloads packages (needs internet, first time only)
npm run build    # builds the website
npm start        # open http://localhost:4000
```

The database is created with demo data on first start. An "ExperimentalWarning: SQLite" message is normal.

While editing code, use two terminals: `npm run dev:backend` and `npm run dev:frontend`, then open http://localhost:5173.

## Demo logins (password for all: `eduflo123`)

| Role | ID |
|---|---|
| Student | EF2025001 |
| Teacher (approves years 1 and 2) | T101 |
| Teacher (approves years 3 and 4) | T102 |
| Parent of EF2025001 | P101 |
| Admin | ADMIN |
| Gate desk | GATE |

All names and records are made up. `EF2025006` is waiting for approval, so you can try approving it.

## Before real use

1. Copy `backend/.env.example` to `backend/.env`.
2. Set `DEMO_DATA=false`, a strong `ADMIN_PASSWORD` and a long random `JWT_SECRET`.
3. Delete the `backend/data` folder, then start again and sign in as `ADMIN`.
4. In **Manage**, add teachers first, then subjects, timetable and exams. Students register themselves; add parents after their child registers.
5. Host it with **HTTPS**, and back up `backend/data` regularly.

## Use it as a phone app

EduFlo is a Progressive Web App. On an HTTPS address, open it in Chrome on Android and choose **Install app**, or in Safari on iPhone choose **Share > Add to Home Screen**.

To try it on a phone on the same Wi-Fi without hosting, open `http://YOUR-COMPUTER-IP:4000` (installing and pop-up alerts need HTTPS).
For QR attendance, the teacher should also open EduFlo with that address, not `localhost`, so the QR link works on students' phones.

## Features

- **Students:** growth score, next actions, month calendar, 75% calculator, internal and semester marks, PDF marksheet, SGPA target, entry/exit count, assignments, study plan, portfolio and PDF resume, leave and gate pass, complaints with status, mentor, timetable, exam countdown, notes and papers, events, forum, badges, alerts.
- **Teachers:** list or rotating-QR attendance, marks with draft/publish, CSV upload and change history, all student details, needs-help filter, approvals by department and year, inbox, assignments, notices.
- **Parents:** child's progress, attendance, marks, activities, gate times, mentor meetings and alerts. Complaints stay private.
- **Admin and gate:** accounts, password reset, subjects, timetable, exams, entry/exit recording.

## Folders

```
eduflo/
  backend/src/       schema.sql (database), routes/ (REST API), growth.js (score and grade rules)
  backend/tests/     API tests: npm test
  frontend/src/      pages/ (screens), components/, styles.css (colours and fonts)
  frontend/public/   app icon, manifest, service worker
  .github/workflows/ runs tests and build on GitHub
```

## Put it on GitHub

```bash
git init && git add . && git commit -m "EduFlo first version"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/eduflo.git
git push -u origin main
```

## Current limits

- Installable web app, not a Play Store / App Store package.
- Alerts pop up only while EduFlo is open (no background push).
- Entry/exit needs a gate desk: type the number, or use a scanner that types it.
- Rotating QR makes proxy attendance harder but cannot fully stop a shared code.
- Study plan follows fixed rules; it is not AI.
- Hindi covers menus and main headings only.
- Notes and certificates are shared as links, not file uploads.
- Grading rules are examples. Change `backend/src/growth.js` to match your university.
- SQLite suits a demo or a small college. Move to PostgreSQL or MySQL for a large one.
- Student data is sensitive: get consent and follow India's data protection law before real use.
