CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('student','teacher','parent','admin','gate')),
  login_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending','active','rejected')),
  department TEXT, year INTEGER, semester INTEGER,
  phone TEXT, email TEXT,
  mentor_id INTEGER REFERENCES users(id),
  target_sgpa REAL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Which years a teacher may approve (within their department)
CREATE TABLE IF NOT EXISTS teacher_years (
  teacher_id INTEGER NOT NULL REFERENCES users(id), year INTEGER NOT NULL,
  PRIMARY KEY (teacher_id, year)
);
CREATE TABLE IF NOT EXISTS parent_links (
  parent_id INTEGER NOT NULL REFERENCES users(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (parent_id, student_id)
);
CREATE TABLE IF NOT EXISTS subjects (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  department TEXT NOT NULL, year INTEGER NOT NULL, semester INTEGER NOT NULL,
  credits INTEGER NOT NULL DEFAULT 4, teacher_id INTEGER REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES users(id),
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('P','A')),
  method TEXT NOT NULL DEFAULT 'manual',
  marked_by INTEGER REFERENCES users(id),
  UNIQUE (student_id, subject_id, date)
);
CREATE TABLE IF NOT EXISTS marks (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES users(id),
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  exam TEXT NOT NULL CHECK (exam IN ('I1','I2','I3','SEM')),
  score REAL NOT NULL, max REAL NOT NULL,
  published INTEGER NOT NULL DEFAULT 0,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (student_id, subject_id, exam)
);
CREATE TABLE IF NOT EXISTS marks_history (
  id INTEGER PRIMARY KEY, student_id INTEGER, subject_id INTEGER, exam TEXT,
  old_score REAL, new_score REAL, changed_by INTEGER REFERENCES users(id),
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS gate_logs (
  id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES users(id),
  direction TEXT NOT NULL CHECK (direction IN ('IN','OUT')),
  date TEXT NOT NULL, time TEXT NOT NULL, recorded_by INTEGER
);
CREATE TABLE IF NOT EXISTS complaints (
  id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES users(id),
  category TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted','In Review','Resolved')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, resolved_at TEXT
);
CREATE TABLE IF NOT EXISTS complaint_replies (
  id INTEGER PRIMARY KEY, complaint_id INTEGER NOT NULL REFERENCES complaints(id),
  user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS activities (
  id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES users(id),
  type TEXT NOT NULL, title TEXT NOT NULL, details TEXT, date TEXT NOT NULL, link TEXT,
  verified INTEGER NOT NULL DEFAULT 0, verified_by INTEGER
);
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK (type IN ('leave','gatepass')),
  from_date TEXT NOT NULL, to_date TEXT NOT NULL, reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Approved','Rejected')),
  decided_by INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS notices (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL,
  department TEXT, year INTEGER, author_id INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL, body TEXT NOT NULL, is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS assignments (
  id INTEGER PRIMARY KEY, subject_id INTEGER NOT NULL REFERENCES subjects(id),
  title TEXT NOT NULL, details TEXT NOT NULL, due_date TEXT NOT NULL, created_by INTEGER
);
CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY, assignment_id INTEGER NOT NULL REFERENCES assignments(id),
  student_id INTEGER NOT NULL REFERENCES users(id), content TEXT NOT NULL,
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, grade TEXT, feedback TEXT,
  UNIQUE (assignment_id, student_id)
);
CREATE TABLE IF NOT EXISTS resources (
  id INTEGER PRIMARY KEY, subject_id INTEGER NOT NULL REFERENCES subjects(id),
  kind TEXT NOT NULL CHECK (kind IN ('notes','paper')), title TEXT NOT NULL, url TEXT NOT NULL, added_by INTEGER
);
CREATE TABLE IF NOT EXISTS timetable (
  id INTEGER PRIMARY KEY, subject_id INTEGER NOT NULL REFERENCES subjects(id),
  weekday INTEGER NOT NULL, start_time TEXT NOT NULL, room TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS exams (
  id INTEGER PRIMARY KEY, subject_id INTEGER NOT NULL REFERENCES subjects(id),
  name TEXT NOT NULL, date TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, club TEXT NOT NULL, date TEXT NOT NULL,
  venue TEXT NOT NULL, details TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS event_signups (
  event_id INTEGER NOT NULL REFERENCES events(id), student_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (event_id, student_id)
);
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  parent_id INTEGER REFERENCES posts(id) ON DELETE CASCADE, title TEXT, body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS meetings (
  id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES users(id),
  teacher_id INTEGER NOT NULL REFERENCES users(id), requested_by INTEGER NOT NULL REFERENCES users(id),
  topic TEXT NOT NULL, preferred_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Approved','Rejected')),
  reply TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS mentor_notes (
  id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES users(id),
  teacher_id INTEGER NOT NULL REFERENCES users(id), note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS qr_sessions (
  id INTEGER PRIMARY KEY, subject_id INTEGER NOT NULL REFERENCES subjects(id),
  teacher_id INTEGER NOT NULL, date TEXT NOT NULL, secret TEXT NOT NULL,
  expires_at INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0
);
