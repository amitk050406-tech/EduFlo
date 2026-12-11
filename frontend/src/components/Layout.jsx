import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { useSettings, Toggles } from '../i18n.jsx';
import { Empty, Form } from './ui.jsx';

export const Brand = () => <span className="brand"><img src="/icon.svg" alt="" />EduFlo</span>;

function useInstall() {
  const [prompt, set] = useState(null);
  useEffect(() => {
    const h = e => { e.preventDefault(); set(e); };
    addEventListener('beforeinstallprompt', h);
    return () => removeEventListener('beforeinstallprompt', h);
  }, []);
  return prompt && (() => { prompt.prompt(); set(null); });
}

function Alerts() {
  const { t } = useSettings();
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  const newest = useRef(null);
  const { pathname } = useLocation();
  useEffect(() => {
    const poll = () => api('/notifications').then(rows => {
      if (newest.current != null && window.Notification?.permission === 'granted')
        rows.filter(r => r.id > newest.current).forEach(r => { try { new Notification(r.title, { body: r.body }); } catch { /* some phones block this */ } });
      newest.current = rows[0]?.id || 0;
      setList(rows);
    }).catch(() => {});
    poll();
    const timer = setInterval(poll, 20000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    setOpen(wasOpen => {
      if (wasOpen) setList(prev => prev.map(n => ({ ...n, is_read: 1 })));
      return false;
    });
  }, [pathname]);
  const unread = list.filter(n => !n.is_read).length;
  function close() {
    setOpen(false);
    setList(prev => prev.map(n => ({ ...n, is_read: 1 })));
  }
  function toggle() {
    if (open) { close(); return; }
    setOpen(true);
    if (unread) api('/notifications/read', {}).catch(() => {});
  }
  return (
    <div className="alerts">
      <button className="chip" onClick={toggle} aria-expanded={open}>{t('Alerts')}{unread > 0 && <b>{unread}</b>}</button>
      {open && (
        <div className="drop">
          {window.Notification?.permission === 'default' && <button className="link" onClick={() => Notification.requestPermission().then(close)}>Show pop-up alerts on this device</button>}
          {list.length === 0 && <Empty>No alerts yet.</Empty>}
          {list.map(n => <div key={n.id} className={n.is_read ? '' : 'unread'}><strong>{n.title}</strong><span>{n.body}</span></div>)}
        </div>
      )}
    </div>
  );
}

export default function Layout({ user, links, signOut, children, extra }) {
  const { t } = useSettings();
  const install = useInstall();
  const [more, setMore] = useState(false);
  const [password, setPassword] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => { setMore(false); scrollTo(0, 0); }, [pathname]);
  const item = ([path, label]) => <NavLink key={path} end to={path ? `/app/${path}` : '/app'}>{t(label)}</NavLink>;
  return (
    <div className="shell">
      <aside>
        <Brand />
        <nav>{links.map(item)}</nav>
        <div className="who">
          <strong>{user.name}</strong><span>{user.login_id}</span>
          <button className="link" onClick={() => setPassword(!password)}>{t('Password')}</button>
          <button className="link" onClick={signOut}>{t('Sign out')}</button>
        </div>
      </aside>
      <main>
        <div className="topbar">
          <span className="mobile-only"><Brand /></span>
          {extra}
          <span className="grow" />
          {install && <button className="chip" onClick={install}>Install app</button>}
          <Toggles />
          <Alerts />
        </div>
        {password && (
          <div className="panel">
            <Form submit="Change password" done="Password changed." fields={[['current', 'Current password', 'password'], ['next', 'New password', 'password', { minLength: 8 }]]}
              onSubmit={v => api('/auth/password', v)} />
          </div>
        )}
        {children}
      </main>
      <nav className="tabbar">
        {links.slice(0, 4).map(item)}
        <button onClick={() => setMore(!more)} aria-expanded={more}>{t('More')}</button>
      </nav>
      {more && (
        <div className="sheet">
          {links.slice(4).map(item)}
          <button onClick={() => { setPassword(!password); setMore(false); scrollTo(0, 0); }}>{t('Password')}</button>
          <button onClick={signOut}>{t('Sign out')}</button>
        </div>
      )}
    </div>
  );
}
