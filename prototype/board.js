// 地図のルール。画面にもAIにも依存しない（後でMCPサーバーからも使う）。
// link {from,to} は「fromが終わるとtoに進める」。parent は「どの話から出てきたか」で、依存とは別物。

export const W = 172, H = 78, GAP_X = 24, GAP_Y = 36;
const KINDS = ['task', 'wait', 'goal', 'wish'];
const DAY = 864e5;

export const empty = () => ({ nodes: [], links: [], focus: null, later: [], example: false, rev: '', seen: 0, asked: 0 });
export const newId = () => 'k' + Math.random().toString(36).slice(2, 9);
const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export const find = (s, id) => s.nodes.find(n => n.id === id);

// 保存データやAIの返答など、外から来た地図を安全な形に直す
export function clean(raw) {
  const s = empty(), seen = new Set();
  for (const r of raw?.nodes ?? []) {
    const id = text(r?.id, 40), title = text(r?.title, 80);
    if (!id || !title || seen.has(id)) continue;
    seen.add(id);
    s.nodes.push({
      id, title, kind: KINDS.includes(r.kind) ? r.kind : 'task', who: text(r.who, 40),
      parent: r.parent ? text(r.parent, 40) : null, done: !!r.done, light: !!r.light, said: text(r.said, 120),
      x: num(r.x), y: num(r.y), touched: num(r.touched) ?? Date.now(),
    });
  }
  for (const n of s.nodes) if (!seen.has(n.parent) || n.parent === n.id) n.parent = null;
  for (const l of raw?.links ?? []) addLink(s, l?.from, l?.to, l?.sure !== false);
  s.focus = seen.has(raw?.focus) ? raw.focus : null;
  s.later = [...new Set(raw?.later ?? [])].filter(id => seen.has(id));
  s.example = !!raw?.example;
  s.rev = text(raw?.rev, 40);
  s.seen = num(raw?.seen) ?? 0;
  s.asked = num(raw?.asked) ?? 0;
  place(s);
  return s;
}

function reaches(s, a, b) {
  const todo = [a], seen = new Set();
  while (todo.length) {
    const id = todo.pop();
    if (id === b) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const l of s.links) if (l.from === id) todo.push(l.to);
  }
  return false;
}

// 堂々巡りになるつなぎ方は受け付けない
export function addLink(s, from, to, sure = true) {
  if (!find(s, from) || !find(s, to) || reaches(s, to, from)) return false;
  const old = s.links.find(l => l.from === from && l.to === to);
  if (old) old.sure = old.sure || sure;
  else s.links.push({ from, to, sure: !!sure });
  return true;
}

export function removeNode(s, id) {
  const up = find(s, id)?.parent ?? null;
  s.nodes = s.nodes.filter(n => n.id !== id);
  s.links = s.links.filter(l => l.from !== id && l.to !== id);
  s.later = s.later.filter(x => x !== id);
  for (const n of s.nodes) if (n.parent === id) n.parent = up === n.id ? null : up;
  if (s.focus === id) s.focus = up;
}

export const inInbox = (s, n) => n.kind !== 'goal' && !s.links.some(l => l.from === n.id || l.to === n.id);

// 地図にもつながりにも載っていない「いつかやりたい」は、滞りにも数にも入れない
// done 終わった / wish いつか / ready 今できる / wait 相手待ち / rest まだ考えなくていい
export function status(s, n) {
  if (n.done) return 'done';
  if (n.kind === 'wish') return 'wish';
  if (s.links.some(l => l.to === n.id && !find(s, l.from)?.done)) return 'rest';
  return n.kind === 'wait' ? 'wait' : 'ready';
}

export const idleDays = (n, now = Date.now()) => Math.max(0, Math.floor((now - n.touched) / DAY));

// 「今ここ」までの来た道
export function trail(s) {
  const out = [], seen = new Set();
  for (let n = find(s, s.focus); n && !seen.has(n.id); n = find(s, n.parent)) { seen.add(n.id); out.unshift(n); }
  return out;
}

// 座標のない考えだけ置く。人が場所で覚えているので、置いてある考えは動かさない
// avoid: 見比べるために残して見せる考えの場所も空けておく
// neat でなければ少し崩して置く。頭の中は整列していない
export function place(s, avoid = [], neat = false) {
  const sway = (n, k, r) => neat ? 0 : ([...n.id].reduce((h, c) => (h * 31 + c.charCodeAt(0) * k) % 997, 7) / 997 - .5) * 2 * r;
  const free = (x, y) => ![...s.nodes, ...avoid].some(n => n.x !== null && Math.abs(n.x - x) < W + GAP_X - 1 && Math.abs(n.y - y) < H + 16);
  const near = (x, y) => {
    for (let i = 0; i < 400; i++) {
      const d = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (W + GAP_X) / 2;
      if (free(x + d, y)) return [x + d, y];
    }
    return [x, y];
  };
  const put = (n, x, y) => { [n.x, n.y] = near(x + sway(n, 3, 70), y + sway(n, 7, 14)); };
  for (const n of s.nodes) if (n.x === null || n.y === null) n.x = n.y = null;
  for (let moved = true; moved;) {
    moved = false;
    for (const n of s.nodes) {
      if (n.x !== null || inInbox(s, n)) continue;
      const to = s.links.filter(l => l.from === n.id).map(l => find(s, l.to));
      const from = s.links.filter(l => l.to === n.id).map(l => find(s, l.from)).filter(m => m.x !== null);
      const set = to.filter(m => m.x !== null);
      if (set.length) put(n, set[0].x, Math.max(...set.map(m => m.y)) + H + GAP_Y);
      else if (!to.length && from.length) put(n, from[0].x, Math.min(...from.map(m => m.y)) - H - GAP_Y);
      else if (!to.length) {
        const xs = s.nodes.filter(m => m.x !== null).map(m => m.x);
        put(n, xs.length ? Math.max(...xs) + (W + GAP_X) * 1.5 : 0, 0);
      } else continue;
      moved = true;
    }
  }
}

// 整理して見るときだけの並び。本人が置いた場所には触れない
export function tidy(state) {
  const s = structuredClone(state);
  for (const n of s.nodes) n.x = n.y = null;
  place(s, [], true);
  return new Map(s.nodes.map(n => [n.id, n]));
}

// 頭の前のほうにあるもの: 今ここ、見えている「次」、すぐ手が届く数個。残りはもや
export function foreground(s) {
  const here = find(s, s.focus), live = id => { const n = find(s, id); return n && !n.done ? n : null; };
  if (!here) { const near = choices(s, 'high').map(c => c.node); return { next: near[0] ?? null, near }; }
  const ins = id => s.links.filter(l => l.to === id).map(l => live(l.from)).filter(Boolean);
  const outs = s.links.filter(l => l.from === here.id).map(l => live(l.to)).filter(Boolean);
  let next = null;
  const todo = here.done ? [] : ins(here.id), seen = new Set();
  while (todo.length && !next) {
    const n = todo.shift();
    if (seen.has(n.id)) continue;
    seen.add(n.id);
    if (status(s, n) !== 'rest') next = n; else todo.push(...ins(n.id));
  }
  next ??= outs[0] ?? null;
  const near = [next, ...ins(here.id), ...outs, live(here.parent), ...s.nodes.filter(n => n.parent === here.id && !n.done)];
  return { next, near: [...new Set(near)].filter(n => n && n !== here).slice(0, 4) };
}

// AIの返答を地図の写しに当てる。元の地図は変えない
export function applyOps(state, answer, now = Date.now()) {
  const s = structuredClone(state), ids = new Map(), changed = new Set();
  const ops = Array.isArray(answer?.ops) ? answer.ops.slice(0, 60) : [];
  const id = v => ids.get(v) ?? (find(s, v) ? v : null);
  for (const o of ops) if (o?.op === 'add' && text(o.title, 80)) {
    const n = { id: newId(), title: text(o.title, 80), kind: KINDS.includes(o.kind) ? o.kind : 'task',
      who: text(o.who, 40), parent: null, done: !!o.done, light: !!o.light, said: '', x: null, y: null, touched: now };
    if (o.id) ids.set(o.id, n.id);
    s.nodes.push(n); changed.add(n.id);
  }
  let i = 0;
  const added = s.nodes.slice(state.nodes.length);
  for (const o of ops) if (o?.op === 'add' && text(o.title, 80)) {
    const n = added[i++], p = id(o.parent);
    if (p && p !== n.id) n.parent = p;
  }
  // 外す・消すを先に行い、組み直しで偽の循環が出ないようにする
  let broken = 0;
  for (const o of ops) {
    if (o?.op === 'unlink') {
      const a = id(o.from), b = id(o.to), before = s.links.length;
      s.links = s.links.filter(l => !(l.from === a && l.to === b));
      if (s.links.length < before) { broken++; changed.add(a).add(b); }
    } else if (o?.op === 'remove' && id(o.id)) { broken++; removeNode(s, id(o.id)); }
  }
  for (const o of ops) {
    if (o?.op === 'link') {
      const a = id(o.from), b = id(o.to);
      if (a && b && addLink(s, a, b, o.sure === true)) changed.add(a).add(b);
    } else if (o?.op === 'update') {
      const n = find(s, id(o.id));
      if (!n) continue;
      if (text(o.title, 80)) n.title = text(o.title, 80);
      if (KINDS.includes(o.kind)) n.kind = o.kind;
      if (typeof o.who === 'string') n.who = text(o.who, 40);
      if (typeof o.done === 'boolean') n.done = o.done;
      if (typeof o.light === 'boolean') n.light = o.light;
      n.touched = now; changed.add(n.id);
    }
  }
  const focus = id(answer?.focus);
  if (focus) s.focus = focus;
  if (Array.isArray(answer?.later)) s.later = [...new Set(answer.later.map(id))].filter(Boolean);
  s.later = s.later.filter(x => x !== s.focus);
  place(s, state.nodes.filter(n => n.x !== null && !find(s, n.id)));
  return { state: s, changed: [...changed].filter(x => find(s, x)), propose: answer?.propose === true || broken >= 2 };
}

// 今の調子に合う「取れるもの」。理由も添え、選ぶのは本人
export function choices(s, energy) {
  const path = new Set(trail(s).map(n => n.id));
  const opens = n => s.links.filter(l => l.from === n.id && !find(s, l.to).done).map(l => find(s, l.to));
  const frees = n => opens(n).filter(m => s.links.every(l => l.to !== m.id || l.from === n.id || find(s, l.from).done));
  const score = n => (energy === 'low' ? 10 * n.light : 0) + 3 * frees(n).length + opens(n).length + (path.has(n.id) ? 2 : 0);
  return s.nodes.filter(n => n.kind === 'task' && status(s, n) === 'ready').sort((a, b) => score(b) - score(a))
    .slice(0, energy === 'low' ? 1 : energy === 'high' ? 3 : 2)
    .map(n => ({ node: n, next: frees(n)[0] ?? opens(n)[0] ?? null }));
}

const open = (s, n) => ['ready', 'wait'].includes(status(s, n)) && n.kind !== 'goal';
// 相手待ちのまま動いていないもの（長い順）
export const stalled = (s, days = 3, now = Date.now()) =>
  s.nodes.filter(n => status(s, n) === 'wait' && idleDays(n, now) >= days).sort((a, b) => a.touched - b.touched);
// 留守のあいだに現実とずれたかもしれないもの。一度に5つまで
export const stale = (s, days = 3, now = Date.now()) =>
  s.nodes.filter(n => open(s, n) && idleDays(n, now) >= days).sort((a, b) => a.touched - b.touched).slice(0, 5);

// どこへでも持ち出せる文字の形
export function outline(s) {
  const group = { ready: '今できる', wait: '待ち', rest: 'まだ考えなくていい', wish: 'いつかやりたい', done: '終わった' };
  return Object.entries(group).map(([k, label]) => {
    const list = s.nodes.filter(n => status(s, n) === k);
    return list.length ? `■ ${label}\n` + list.map(n => {
      const pre = s.links.filter(l => l.to === n.id).map(l => find(s, l.from).title);
      return `- ${n.title}${n.who ? `（${n.who}）` : ''}${pre.length ? ` ← ${pre.join('、')}` : ''}`;
    }).join('\n') : '';
  }).filter(Boolean).join('\n\n');
}

const ago = d => new Date(Date.now() - d * DAY).getTime();
export const example = () => clean({
  example: true, focus: 'reward', later: ['collect', 'prof'],
  nodes: [
    { id: 'goal', title: '卒業研究', kind: 'goal', x: 110, y: 0 },
    { id: 'write', title: '論文を書く', parent: 'goal', x: -60, y: 120 },
    { id: 'collect', title: 'データを集める', parent: 'goal', x: 90, y: 235 },
    { id: 'ethics', title: '倫理審査が通る', kind: 'wait', who: '倫理委員会', parent: 'goal', x: -110, y: 345 },
    { id: 'prof', title: '先生の許可', kind: 'wait', who: '先生', parent: 'goal', x: 150, y: 365, touched: ago(5) },
    { id: 'consent', title: '同意書を作る', parent: 'ethics', x: 10, y: 465 },
    { id: 'slack', title: '先生にSlackを送る', parent: 'prof', done: true, x: 230, y: 490, touched: ago(5) },
    { id: 'reward', title: '謝礼の書き方を決める', said: '謝礼って、金額まで書かないとだめなんだっけ', parent: 'consent', x: -70, y: 592 },
    { id: 'slides', title: '中間発表のスライド' },
    { id: 'book', title: '図書館の本を返す', light: true },
    { id: 'trip', title: 'ひとりで海を見に行く', kind: 'wish' },
  ],
  links: [['write', 'goal'], ['collect', 'write'], ['ethics', 'collect'], ['prof', 'collect', false],
    ['consent', 'ethics'], ['slack', 'prof'], ['reward', 'consent']].map(([from, to, sure = true]) => ({ from, to, sure })),
});
