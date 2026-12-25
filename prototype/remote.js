// 自分のCloudflareに置いた時の保存先。ミューズが変えた地図も、ここから届く。
// claude.ai に置いた版と手元の版では使わない
const KEY = 'atama-key';
export async function remote(onClash) {
  let base = null, key = localStorage.getItem(KEY) ?? '';
  const call = (path, init = {}) => fetch(path, { ...init, cache: 'no-store', headers: { authorization: `Bearer ${encodeURIComponent(key) === key ? key : ''}`, 'content-type': 'application/json' } });
  let r = await call('api/map');
  if (r.status === 404) return null; // 手元で開いている
  for (let first = !key; r.status === 401; first = false) {
    key = (prompt(first ? '合言葉を入れてください' : '合言葉が違います。もう一度入れてください') ?? '').trim();
    if (!key) throw new Error('no key');
    r = await call('api/map');
  }
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  localStorage.setItem(KEY, key);
  const snap = state => { base = state?.rev ?? null; return { exists: !!state, data: () => state }; };
  let first = snap((await r.json()).state), tell = () => {}, busy = false;
  const poll = async () => {
    if (busy || document.hidden) return;
    busy = true;
    try { const was = base, a = await call('api/map'); if (a.ok) { const { state } = await a.json(); if (base === was && state && state.rev !== base && tell({ exists: true, data: () => state }) !== false) base = state.rev; } } catch { /* 次の回で試す */ }
    busy = false;
  };
  return { doc: () => ({
    get: async () => first,
    set: async state => {
      const a = await call('api/map', { method: 'PUT', body: JSON.stringify({ form: 4, base, state }) });
      if (a.status === 409) { const now = (await a.json()).state; base = now.rev; onClash(now); return; }
      if (!a.ok) throw new Error(`HTTP ${a.status}`);
      base = state.rev;
    },
    onSnapshot: fn => { tell = fn; setInterval(poll, 5000); document.addEventListener('visibilitychange', poll); },
  }) };
}
