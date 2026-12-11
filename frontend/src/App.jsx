import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api, token } from './api.js';
import { Settings } from './i18n.jsx';
import Layout from './components/Layout.jsx';
import { useLoad, Load, Empty } from './components/ui.jsx';
import * as S from './pages/student.jsx';
import * as T from './pages/teacher.jsx';
import { Manage, Gate } from './pages/admin.jsx';
import { Landing, Login, Register, CheckIn } from './pages/public.jsx';

// Menu for each role: [path, label, screen]. The first four appear in the phone tab bar.
const MENUS = {
  student: [['', 'Home', S.Home], ['attendance', 'Attendance', S.Attendance], ['marks', 'Marks', S.Marks], ['assignments', 'Assignments', S.Assignments],
    ['plan', 'Study plan', S.Plan], ['portfolio', 'Portfolio', S.Portfolio], ['requests', 'Leave and gate pass', S.Requests], ['complaints', 'Complaints', S.Complaints],
    ['mentor', 'Mentor', S.Mentor], ['campus', 'Campus', S.Campus], ['forum', 'Forum', S.Forum]],
  parent: [['', 'Home', S.Home], ['attendance', 'Attendance', S.Attendance], ['marks', 'Marks', S.Marks], ['mentor', 'Mentor', S.Mentor],
    ['assignments', 'Assignments', S.Assignments], ['portfolio', 'Portfolio', S.Portfolio], ['requests', 'Leave and gate pass', S.Requests], ['campus', 'Campus', S.Campus]],
  teacher: [['', 'Approvals', T.Overview], ['attendance', 'Attendance', T.TakeAttendance], ['marks', 'Marks', T.EnterMarks], ['students', 'Students', T.Students],
    ['inbox', 'Inbox', T.Inbox], ['classwork', 'Classwork', T.Classwork], ['campus', 'Campus', S.Campus], ['forum', 'Forum', S.Forum]],
  admin: [['', 'Manage', Manage], ['students', 'Students', T.Students], ['approvals', 'Approvals', T.Overview], ['inbox', 'Inbox', T.Inbox],
    ['gate', 'Gate desk', Gate], ['campus', 'Campus', S.Campus], ['forum', 'Forum', S.Forum]],
  gate: [['', 'Gate desk', Gate]],
};

function Portal({ user, signOut }) {
  const parent = user.role === 'parent';
  const children = useLoad(parent ? '/children' : null);
  const [childId, setChild] = useState(null);
  const child = parent ? children.data?.find(c => c.id === childId) || children.data?.[0] : null;
  const menu = MENUS[user.role];
  const props = {
    user, role: user.role, readOnly: parent,
    sid: parent ? child?.id : user.role === 'student' ? user.id : null,
    semester: parent ? child?.semester : user.semester,
    name: parent ? child?.name : user.name,
  };
  const picker = parent && children.data?.length > 1 && (
    <select aria-label="Child" value={child.id} onChange={e => setChild(Number(e.target.value))}>{children.data.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
  );
  const screens = (
    <Routes>
      {menu.map(([path, , Screen]) => <Route key={path} path={path || '/'} element={<Screen key={props.sid} {...props} />} />)}
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  );
  return (
    <Layout user={user} links={menu} signOut={signOut} extra={picker}>
      {parent ? <Load of={children}>{list => (list.length ? screens : <Empty>No child is linked to this account. Contact the office.</Empty>)}</Load> : screens}
    </Layout>
  );
}

export default function App() {
  const [user, setUser] = useState(undefined);
  const location = useLocation();
  useEffect(() => {
    if (!token.get()) return setUser(null);
    api('/auth/me').then(setUser).catch(() => setUser(null));
  }, []);
  const signOut = () => { token.set(null); window.location.assign('/'); };
  const needUser = el => (user ? el : <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />);
  return (
    <Settings>
      {user === undefined ? <p className="boot">Loading…</p> : (
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={user && !location.search ? <Navigate to="/app" replace /> : <Login onLogin={setUser} />} />
          <Route path="/register" element={<Register />} />
          <Route path="/checkin" element={needUser(<CheckIn />)} />
          <Route path="/app/*" element={needUser(user && <Portal user={user} signOut={signOut} />)} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
    </Settings>
  );
}
