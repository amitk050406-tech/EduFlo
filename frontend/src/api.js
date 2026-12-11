export const token = {
  get: () => { try { return localStorage.getItem('eduflo-token'); } catch { return null; } },
  set: v => { try { v ? localStorage.setItem('eduflo-token', v) : localStorage.removeItem('eduflo-token'); } catch { /* private mode */ } },
};

async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(token.get() && { Authorization: `Bearer ${token.get()}` }) },
  }).catch(() => { throw new Error('Cannot reach the server. Check your connection.'); });
  if (res.status === 401 && token.get()) {
    token.set(null);
    if (path !== '/auth/me' && location.pathname !== '/login') {
      location.assign(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
    }
  }
  return res;
}

export async function api(path, body, method) {
  const res = await request(path, { method: method || (body ? 'POST' : 'GET'), body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

export async function download(path, filename) {
  const res = await request(path);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Download failed.');
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
