import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';

// Load data from the API, with a reload() after changes
export function useLoad(path) {
  const [state, set] = useState({ data: null, error: '', path });
  const reload = useCallback(() => {
    if (!path) return;
    api(path).then(data => set({ data, error: '', path })).catch(e => set({ data: null, error: e.message, path }));
  }, [path]);
  useEffect(() => { reload(); }, [reload]);
  return state.path === path ? { ...state, reload } : { data: null, error: '', reload };
}

export function Load({ of, children }) {
  if (of.error) return <p className="msg bad" role="alert">{of.error} <button className="link" onClick={of.reload}>Try again</button></p>;
  if (of.data == null) return <p className="muted">Loading…</p>;
  return children(of.data);
}

export const Panel = ({ title, action, children, tone = '' }) => (
  <section className={`panel ${tone}`}>
    {(title || action) && <header><h2>{title}</h2>{action}</header>}
    {children}
  </section>
);

export const Empty = ({ children }) => <p className="empty">{children}</p>;

const TONES = { Resolved: 'good', Approved: 'good', P: 'good', 'In Review': 'warn', Pending: 'warn', Submitted: 'warn', Rejected: 'bad', A: 'bad' };
export const Pill = ({ children, tone }) => <span className={`pill ${tone || TONES[children] || ''}`}>{children}</span>;

export function Meter({ value, min }) {
  return (
    <span className="meter" role="img" aria-label={`${value} percent`}>
      <i style={{ width: `${Math.min(100, value)}%` }} className={min && value < min ? 'low' : ''} />
      {min && <b style={{ left: `${min}%` }} />}
    </span>
  );
}

/* Small form builder: fields are [name, label, type, extra] */
export function Form({ fields, submit, onSubmit, initial = {}, done = 'Saved.' }) {
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  async function send(e) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true); setMsg(null);
    try {
      const result = await onSubmit(Object.fromEntries(new FormData(form)));
      if (form.isConnected) form.reset();
      setMsg({ ok: true, text: result?.message || done });
    } catch (err) { setMsg({ ok: false, text: err.message }); }
    setBusy(false);
  }
  return (
    <form className="form" onSubmit={send}>
      {fields.map(([name, label, type = 'text', extra = {}]) => {
        const { options, optional, ...rest } = extra;
        const props = { name, required: !optional, defaultValue: initial[name], ...rest };
        return (
          <label key={name} className={type === 'area' ? 'wide' : ''}>
            <span>{label}{optional ? ' (optional)' : ''}</span>
            {type === 'area' ? <textarea rows="3" {...props} />
              : type === 'select' ? <select {...props}>{options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{l}</option>; })}</select>
              : <input type={type} {...props} />}
          </label>
        );
      })}
      <div className="wide row">
        <button className="btn" disabled={busy}>{busy ? 'Please wait…' : submit}</button>
        {msg && <span role="status" className={`msg ${msg.ok ? 'good' : 'bad'}`}>{msg.text}</span>}
      </div>
    </form>
  );
}

// Button that calls the API and reports problems
export function Action({ run, children, className = 'btn small' }) {
  const [busy, setBusy] = useState(false);
  return (
    <button className={className} disabled={busy} onClick={async () => {
      setBusy(true);
      try { await run(); } catch (e) { alert(e.message); }
      setBusy(false);
    }}>{children}</button>
  );
}

export const niceDate = d => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const todayStr = () => new Date().toLocaleDateString('en-CA');
