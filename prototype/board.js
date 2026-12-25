// 考えの地図のルール。画面にもAIにも依存しない（後でMCPサーバーからも使う）。
//   in   … どの考えの中にあるか（全体と部分。何段でも入れ子になる）
//   link … {from,to} は「fromが終わるとtoに進める」（順番）
//   via  … どの話から出てきたか（会話の道。含まれることとも順番とも別）
// 親は中身の「次」ではない。親から見て中身が全部終わっても、終わりと決めるのは本人。
//
// 考えには、終わるもの（task / wait）と、終わらないもの（wish / habit）がある。終わらないものは「全部終わったか」に数えない。
// 道が分かれた後の「通らなかった道」は、終わったのとは別に扱う（status の off）。保存せず、分かれ目の結果から毎回求める。
// 「今できるか」「もう考えなくていいか」は status / isClosed だけで決め、よそで書き直さない。

export const W = 172, H = 78, GAP_X = 24, GAP_Y = 36;
const KINDS = ['task', 'wait', 'wish', 'habit'], DAY = 864e5;
export const ends = n => n.kind === 'task' || n.kind === 'wait';

export const empty = () => ({ v: 2, nodes: [], links: [], at: null, focus: null, later: [], example: false, rev: '', seen: 0, asked: 0 });
export const newId = () => 'k' + Math.random().toString(36).slice(2, 9);
const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const uniq = a => [...new Set(a)];
/* ---------- 日付。時刻は持たず、日本の暦の日だけを 'YYYY-MM-DD' で持つ ---------- */
const day = v => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v) ? v : '');
const days_ = v => uniq((Array.isArray(v) ? v : [v]).map(day)).filter(Boolean).sort().slice(0, 10);
export const today = (now = Date.now()) => new Date(now + 9 * 36e5).toISOString().slice(0, 10);
export const daysTo = (d, now = Date.now()) => Math.round((Date.parse(d) - Date.parse(today(now))) / DAY);
// 候補は幅でも持てる: '2027-01-05'（その日）、'2027-01-05..2027-01-08'、'2027-01-05..'（以降）、'..2027-01-08'（まで）
const span = v => { const [a, b = a] = String(v ?? '').split('..'); return { a: day(a), b: day(b), ok: (a === '' || !!day(a)) && (b === '' || !!day(b)) && !!(day(a) || day(b)) && !(day(a) && day(b) && a > b) }; };
const spans = v => uniq((Array.isArray(v) ? v : [v]).filter(x => span(x).ok)).sort((x, y) => (span(x).a < span(y).a ? -1 : 1)).slice(0, 10);
const spanText = v => { const { a, b } = span(v); return !b ? `${md(a)}以降` : !a ? `${md(b)}まで` : a === b ? md(a) : `${md(a)}〜${md(b)}`; };
export const md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`;
export const find = (s, id) => s.nodes.find(n => n.id === id);
export const inside = (s, id) => s.nodes.filter(n => n.in === id);
// 外側から順に、自分を包んでいるもの
export function around(s, id) {
  const out = [];
  for (let n = find(s, find(s, id)?.in); n && !out.includes(n); n = find(s, n.in)) out.unshift(n);
  return out;
}

/* ---------- 形を守る ---------- */
// 「始まる」「終わる」の前後関係に輪ができるか。入れ子と順番をまとめて調べる
function tangled(s) {
  const next = new Map(s.nodes.flatMap(n => [['<' + n.id, ['>' + n.id]], ['>' + n.id, []]]));
  for (const n of s.nodes) if (next.has('<' + n.in)) { next.get('<' + n.in).push('<' + n.id); next.get('>' + n.id).push('>' + n.in); }
  for (const l of s.links) next.get('>' + l.from)?.push('<' + l.to);
  const mark = new Map();
  const walk = k => {
    if (mark.has(k)) return mark.get(k) === 1;
    mark.set(k, 1);
    if ((next.get(k) ?? []).some(walk)) return true;
    mark.set(k, 2); return false;
  };
  return [...next.keys()].some(walk);
}

// when は「from がこの結果になった時だけ to に進む」
export function addLink(s, from, to, sure = true, when = '') {
  if (!find(s, from) || !find(s, to) || from === to) return false;
  const old = s.links.find(l => l.from === from && l.to === to);
  if (old) { old.sure ||= !!sure; if (text(when, 40)) old.when = text(when, 40); return true; }
  s.links.push({ from, to, sure: !!sure, ...(text(when, 40) ? { when: text(when, 40) } : {}) });
  if (!tangled(s)) return true;
  s.links.pop(); return false;
}

// 中に入れる。包むものとの矢印は意味がなくなるので外す
export function moveInto(s, id, into) {
  const n = find(s, id);
  if (!n || (into !== null && !find(s, into)) || id === into) return false;
  if (n.in === into) return true;
  const was = n.in, links = s.links;
  n.in = into;
  const up = new Set(around(s, id).map(m => m.id));
  s.links = links.filter(l => !((l.from === id && up.has(l.to)) || (l.to === id && up.has(l.from))));
  if (tangled(s)) { n.in = was; s.links = links; return false; }
  n.x = n.y = null;
  return true;
}

export const below = (s, id) => inside(s, id).flatMap(n => [n, ...below(s, n.id)]);

// 消しても、前後の順番はつながったまま残る。deep なら中身ごと、そうでなければ中身は一段外へ
export function removeNode(s, id, deep = false) {
  const n = find(s, id); if (!n) return;
  if (deep) for (const k of inside(s, id)) removeNode(s, k.id, true);
  const pre = s.links.filter(l => l.to === id), post = s.links.filter(l => l.from === id);
  s.links = s.links.filter(l => l.from !== id && l.to !== id);
  for (const k of inside(s, id)) Object.assign(k, { in: n.in, x: null, y: null });
  s.nodes = s.nodes.filter(m => m !== n);
  for (const a of pre) for (const b of post) addLink(s, a.from, b.to, a.sure && b.sure, a.when);
  for (const m of s.nodes) if (m.via === id) m.via = n.via === m.id ? null : n.via;
  s.later = s.later.filter(x => x !== id);
  if (s.at === id) s.at = n.in;
  if (s.focus === id) s.focus = null;
  settle(s);
}

// 中に、これから終わらせるものが増えたら、包むものも開き直す
export const reopen = (s, id) => { const n = find(s, id); if (ends(n) && !n.done) for (const p of around(s, id)) Object.assign(p, { done: false, result: '' }); };

// 今いる階と今ここを食い違わせない
export function settle(s) {
  const f = find(s, s.focus);
  if (f) s.at = f.in; else s.focus = null;
  if (!find(s, s.at)) s.at = null;
}

/* ---------- 読み込み ---------- */
// 前の形では「目的」への矢印で全体を表していた。矢印を「中にある」へ読み替え、順番は残す
function migrate(raw) {
  const nodes = (raw.nodes ?? []).filter(Boolean).map(n => ({ ...n, in: null, via: n.parent ?? null }));
  let links = (raw.links ?? []).filter(Boolean);
  const goals = nodes.filter(n => n.kind === 'goal'), isGoal = new Set(goals.map(g => g.id));
  for (const g of goals) {
    const todo = [g.id], seen = new Set(todo);
    while (todo.length) {
      const id = todo.pop();
      for (const l of links) if (l.to === id && !seen.has(l.from)) {
        seen.add(l.from);
        const n = nodes.find(m => m.id === l.from); if (!n) continue;
        n.in ??= g.id;
        if (!isGoal.has(n.id)) todo.push(n.id);
      }
    }
  }
  links = links.filter(l => nodes.find(n => n.id === l.from)?.in !== l.to);
  return { ...raw, nodes: nodes.map(n => ({ ...n, kind: n.kind === 'goal' ? 'task' : n.kind })), links, at: null };
}

// 保存データやAIの返答など、外から来たものを安全な形に直す
export function clean(raw) {
  if (raw?.nodes && raw.v !== 2) raw = migrate(raw);
  const s = empty(), seen = new Set(), want = new Map();
  for (const r of raw?.nodes ?? []) {
    const id = text(r?.id, 40), title = text(r?.title, 80);
    if (!id || !title || seen.has(id)) continue;
    seen.add(id); if (r.in) want.set(id, r.in);
    s.nodes.push({
      id, title, kind: KINDS.includes(r.kind) ? r.kind : 'task', who: text(r.who, 40), in: null, via: r.via ? text(r.via, 40) : null,
      done: !!r.done && r.kind !== 'habit', result: text(r.result, 40), did: day(r.did), by: day(r.by), ...(r.maybe === undefined && days_(r.on).length > 1 ? { on: [], maybe: days_(r.on) } : { on: days_(r.on), maybe: spans(r.maybe ?? []) }), top: !!r.top, light: !!r.light, said: text(r.said, 120), x: num(r.x), y: num(r.y), touched: num(r.touched) ?? Date.now(), since: num(r.since) ?? num(r.touched) ?? Date.now(),
    });
  }
  for (const n of s.nodes) {
    const { x, y } = n;
    if (moveInto(s, n.id, want.get(n.id) ?? null)) Object.assign(n, { x, y });
    if (!seen.has(n.via) || n.via === n.id) n.via = null;
  }
  for (const l of raw?.links ?? []) addLink(s, l?.from, l?.to, l?.sure !== false, l?.when);
  s.at = seen.has(raw?.at) ? raw.at : null;
  s.focus = seen.has(raw?.focus) ? raw.focus : null;
  settle(s);
  s.later = uniq(raw?.later ?? []).filter(id => seen.has(id));
  s.example = !!raw?.example;
  s.rev = text(raw?.rev, 40);
  s.seen = num(raw?.seen) ?? 0;
  s.asked = num(raw?.asked) ?? 0;
  place(s);
  return s;
}

/* ---------- 読み取る ---------- */
export const isDone = (s, n) => n.done || around(s, n.id).some(p => p.done);
// 分かれ目で選べる道。まだ決まっていないか、決まった方か、通らなかった方か
export const options = (s, n) => uniq(s.links.filter(l => l.from === n.id && l.when).map(l => l.when));
const passed = (s, l) => { const a = find(s, l.from); return !!l.when && a.done && !!a.result && a.result !== l.when; };
// その矢印が、どの分かれ目のどの道を通って来たか
function route(s, l, seen = new Set()) {
  const out = new Map(), add = (k, w) => out.set(k, new Set([...(out.get(k) ?? []), w]));
  if (l.when) add(l.from, l.when);
  if (seen.has(l)) return out; seen.add(l);
  const up = new Set([l.from, ...around(s, l.from).map(n => n.id)]);
  for (const k of s.links) if (up.has(k.to)) for (const [d, ws] of route(s, k, seen)) for (const w of ws) add(d, w);
  return out;
}
const apart = (a, b) => [...a].some(([d, ws]) => b.has(d) && ![...ws].some(w => b.get(d).has(w)));
// 手前にあるもの。同時には通らない道どうしは、まとめて「どちらか」になる
export function before(s, n) {
  const groups = [], some = s.links.some(l => l.when);
  for (const l of s.links) if (l.to === n.id) {
    const r = some ? route(s, l) : new Map(), g = some && groups.find(g => g.every(x => apart(x.r, r)));
    if (g) g.push({ l, r }); else groups.push([{ l, r }]);
  }
  return groups.map(g => g.map(x => x.l));
}
// 通らなかった道。手前のどれかが、選べる道を全部失ったら通らない。ほかの道から来られるなら通る
export function isOff(s, n) {
  if (!s.links.some(l => l.when) || isDone(s, n)) return false;
  const up = find(s, n.in); if (up && isOff(s, up)) return true;
  const gone = l => passed(s, l) || isOff(s, find(s, l.from)), all = before(s, n);
  return all.some(g => g.every(gone) && g.some(l => passed(s, l))) || (all.length > 0 && all.every(g => g.every(gone)));
}
// もう考えなくていい
export const isClosed = (s, n) => isDone(s, n) || isOff(s, n);
// 自分か、自分を包むものが待っている相手。習慣は終わらないので、誰も待たせない
export const blockers = (s, n) => {
  const me = new Set([n.id, ...around(s, n.id).map(p => p.id)]);
  return uniq(s.links.filter(l => me.has(l.to)).filter(l => {
    const a = find(s, l.from);
    return a.kind !== 'habit' && (!isClosed(s, a) || (!!l.when && a.done && !a.result)); // 終わっても、どちらになったか分からなければ進めない
  }).map(l => find(s, l.from)));
};
// その日にやると決まっていて、まだその日でない。候補（maybe）は決まった日ではないので、休みにしない
export const later_ = (n, now = Date.now()) => n.kind === 'task' && n.on.length > 0 && n.on[0] > today(now);
// done 終わった / off 通らなかった道 / habit 習慣 / wish いつか / rest まだ考えなくていい / open 中に続きがある / check 中身が全部終わった / wait 相手待ち / ready 今できる
export function status(s, n, now = Date.now()) {
  if (isDone(s, n)) return 'done';
  if (isOff(s, n)) return 'off';
  if (!ends(n)) return n.kind;
  if (blockers(s, n).length) return 'rest';
  const kids = inside(s, n.id), must = kids.filter(k => ends(k) && !isOff(s, k));
  if (kids.length) return must.length && must.every(k => k.done) ? 'check' : 'open';
  return n.kind === 'wait' ? 'wait' : later_(n, now) ? 'rest' : 'ready';
}
// 順番の中で、いま頭に置かなくていいもの
const aside = (s, n) => ['done', 'off', 'wish', 'habit'].includes(status(s, n));

// 種類を変える。続けることに「終わった」は無いので、一緒に消す
export function setKind(s, id, kind) { const n = find(s, id); n.kind = kind; if (kind === 'habit') Object.assign(n, { done: false, result: '' }); reopen(s, id); }

/* ---------- 急ぎと大事さ ---------- */
// いつまでに要るか。自分の日付だけでなく、包むものと、この先に控えているものの日付も効く
export function due(s, n, now = Date.now()) {
  const seen = new Set(); let best = null;
  const see = m => {
    if (!m || seen.has(m.id) || isClosed(s, m) || !ends(m)) return;
    seen.add(m.id);
    const own = [m.by, m.on.find(d => d >= today(now)) ?? m.on.at(-1), ...m.maybe.map(v => span(v).a || span(v).b).filter(d => d >= today(now))].filter(Boolean).sort()[0];
    if (own && (!best || own < best.date)) best = { date: own, left: daysTo(own, now), node: m };
    for (const l of s.links) if (l.from === m.id) { const to = find(s, l.to); see(to); if (!isClosed(s, to)) below(s, to.id).forEach(see); }
    see(find(s, m.in));
  };
  see(n);
  return best;
}
export const isTop = (s, n) => n.top || around(s, n.id).some(p => p.top);
// 3日以内に迫るもの、本人がいちばん大事と言ったもの、締切の近いもの、の順。同じなら0
export function sooner(s, a, b, now = Date.now()) {
  const key = n => { const d = due(s, n, now), left = d?.left ?? 1e6; return [left <= 3 ? 0 : isTop(s, n) ? 1 : d ? 2 : 3, left]; };
  const [x, y] = [key(a), key(b)]; return x[0] - y[0] || x[1] - y[1];
}
export const dated = (s, now = Date.now()) => s.nodes.filter(n => ends(n) && !isClosed(s, n)).flatMap(n => [
  ...(n.by ? [{ date: n.by, how: '締切', text: `${md(n.by)}まで` }] : []), ...n.on.map(d => ({ date: d, how: '当日', text: md(d) })),
  ...n.maybe.map(v => [v, span(v)]).filter(([, r]) => !r.b || r.b >= today(now)).map(([v, r]) => ({ date: [r.a || today(now), today(now)].sort()[1], how: '候補', text: spanText(v), wide: r.a !== r.b })),
].map(d => ({ ...d, left: daysTo(d.date, now), node: n }))).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
// 同じ日に重なっているもの。その日を使う予定どうしと、ただ期限が同じだけのものは分ける。
// 幅のある候補は、ほかの日も選べるので数えない。包むものと中身も、重なりに数えない
export function clashes(s, now = Date.now()) {
  const all = dated(s, now).filter(d => d.left >= 0 && !d.wide);
  return uniq(all.map(d => d.date)).map(date => {
    const on = all.filter(d => d.date === date);
    const items = on.filter(d => !on.some(e => e !== d && (e.node === d.node ? on.indexOf(e) < on.indexOf(d) : around(s, e.node.id).includes(d.node))));
    const busy = items.filter(d => d.how !== '締切').length;
    return { date, kind: busy > 1 ? '予定が重なる' : busy ? '予定の日に締切もある' : '締切が同じ日', items };
  }).filter(c => c.items.length > 1);
}
export const inInbox = (s, n) => n.in === null && n.x === null && !inside(s, n.id).length && !s.links.some(l => l.from === n.id || l.to === n.id);
// touched は本人が最後に触れた時、since は今の状態が始まった時。名前や日付を直しても、待った日数は変わらない
export const idleDays = (n, now = Date.now()) => Math.max(0, Math.floor((now - n.touched) / DAY));
export const waitDays = (n, now = Date.now()) => Math.max(0, Math.floor((now - n.since) / DAY));
// 手前が片づいて相手の番になったら、そこから数え始める
export function begin(old, s, now = Date.now(), told = new Set()) {
  for (const n of s.nodes) { const o = find(old, n.id); if (n.kind === 'wait' && o && !told.has(n.id) && status(old, o, now) === 'rest' && status(s, n, now) === 'wait') n.since = now; }
}

// 話してきた道
export function trail(s) {
  const out = [];
  for (let n = find(s, s.focus ?? s.at); n && !out.includes(n); n = find(s, n.via ?? n.in)) out.unshift(n);
  return out;
}

// その中で最初に手をつけるもの。まだ順番が来ていない階でも、入口は分かる
export function first(s, id) {
  const kids = inside(s, id).filter(n => !inInbox(s, n) && !aside(s, n));
  const free = kids.filter(n => !s.links.some(l => l.to === n.id && kids.some(k => k.id === l.from)));
  const rank = n => ['ready', 'open', 'check', 'wait'].indexOf(status(s, n)) + 1 || 9;
  return free.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

// 今いる階で、頭の前のほうにあるもの
export function foreground(s) {
  const level = inside(s, s.at).filter(n => !inInbox(s, n) && !aside(s, n));
  const here = find(s, s.focus), has = n => level.includes(n), can = n => status(s, n) !== 'rest';
  const pre = here ? blockers(s, here).filter(has) : [];
  const post = here ? s.links.filter(l => l.from === here.id).map(l => find(s, l.to)).filter(has) : [];
  const rest = level.filter(n => n !== here);
  const near = uniq([...pre.filter(can), ...post, ...pre, ...rest.filter(can), ...(here ? [] : [first(s, s.at)])]).filter(n => n && n !== here).slice(0, 4);
  return { next: near[0] ?? null, near };
}

// 今の調子に合う「取れるもの」。どの階にあっても、実際に動ける末端だけ
export function choices(s, energy) {
  const path = new Set(around(s, s.focus ?? s.at).map(n => n.id));
  const opens = n => s.links.filter(l => l.from === n.id).map(l => find(s, l.to)).filter(m => !isClosed(s, m));
  const frees = n => opens(n).filter(m => blockers(s, m).every(b => b === n));
  const score = n => 3 * frees(n).length + opens(n).length + 2 * path.has(n.in);
  return s.nodes.filter(n => n.kind === 'task' && status(s, n) === 'ready').sort((a, b) => (energy === 'low' ? b.light - a.light : 0) || sooner(s, a, b) || score(b) - score(a))
    .slice(0, energy === 'low' ? 1 : energy === 'high' ? 3 : 2)
    .map(n => ({ node: n, next: frees(n)[0] ?? opens(n)[0] ?? null, within: find(s, n.in) ?? null, due: due(s, n) }));
}

const byAge = (a, b) => a.touched - b.touched;
export const stalled = (s, days = 3, now = Date.now()) => s.nodes.filter(n => status(s, n) === 'wait' && idleDays(n, now) >= days).sort(byAge);
// 留守のあいだに現実とずれたかもしれないもの。一度に5つまで
export const stale = (s, days = 3, now = Date.now()) =>
  s.nodes.filter(n => ['ready', 'wait'].includes(status(s, n)) && idleDays(n, now) >= days).sort(byAge).slice(0, 5);

// 全体を、入れ子と順番どおりに並べたもの
export function tree(s, id = null, depth = 0) {
  const left = inside(s, id), out = [];
  while (left.length) {
    const i = left.findIndex(n => !s.links.some(l => l.to === n.id && left.some(m => m.id === l.from)));
    const [n] = left.splice(Math.max(0, i), 1);
    out.push({ node: n, depth }, ...tree(s, n.id, depth + 1));
  }
  return out;
}

// 「第2回修正」と「第1回修正」、「もう一度チェック」と「チェック」を同じ作業とみなす
const sameWork = t => t.replace(/第?\s*[0-9０-９一二三四五六七八九十]+\s*(回目|回|度目|度|稿|版)?(の)?|もう一度|もう一回|再度|再び|^再/g, '').replace(/\s/g, '');

// ある階の形。下の段から順に、同時に進められるものを1段にまとめる。
// 同じ作業の並びが繰り返していれば、1回ぶんを1段にする（round が何回目か）
export function shape(s, id = null) {
  const kids = inside(s, id).filter(n => !inInbox(s, n)), deep = new Map();
  const pre = n => s.links.filter(l => l.to === n.id).map(l => kids.find(k => k.id === l.from)).filter(Boolean);
  // 中身どうしの待ちも、包みの上下に反映する。互いに待ち合う枝は、上下を決めない
  const up = i => { let n = find(s, i); while (n && !kids.includes(n)) n = find(s, n.in); return n; };
  const lifted = s.links.map(l => [up(l.from), up(l.to)]).filter(([a, b]) => a && b && a !== b);
  const reach = (a, b, seen = new Set()) => a === b || (!seen.has(a) && !!seen.add(a) && lifted.some(([x, y]) => x === a && reach(y, b, seen)));
  const below_ = n => uniq([...pre(n), ...lifted.filter(([a, b]) => b === n && !reach(b, a)).map(([a]) => a)]);
  const depth = n => { if (!deep.has(n)) { deep.set(n, 0); deep.set(n, Math.max(0, ...below_(n).map(p => depth(p) + 1))); } return deep.get(n); };
  const rows = [];
  for (const n of kids) (rows[depth(n)] ??= []).push(n);
  const work = rows.map(r => r.length === 1 && !inside(s, r[0].id).length ? sameWork(r[0].title) : null);
  const out = [];
  for (let i = 0; i < rows.length;) {
    let best = null;
    for (let p = 2; p <= 4; p++) {
      let len = p;
      while (i + len < rows.length && work[i + len] !== null && work[i + len] === work[i + len - p]) len++;
      if (len > p && work.slice(i, i + len).every(w => w) && new Set(work.slice(i, i + p)).size === p) { best = { p, len }; break; }
    }
    if (!best) { out.push({ items: rows[i++] }); continue; }
    for (let k = 0; k < best.len; k += best.p) out.push({ round: k / best.p + 1, of: best.p, items: rows.slice(i + k, i + Math.min(k + best.p, best.len)).flat() });
    i += best.len;
  }
  return out;
}

// 日付を短い言葉にする
export const when = n => [n.by && `${md(n.by)}まで`, n.on.map(md).join('・'), n.maybe.length && `候補 ${n.maybe.map(spanText).join('か')}`].filter(Boolean).join('・');
// 何のあとに進めるかを言葉にする。道が決まった後は、選ばれた道だけを言う
export function after(s, n) {
  const name = l => `「${find(s, l.from).title}」`, groups = before(s, n).map(g => { const left = g.filter(l => !passed(s, l) && !isOff(s, find(s, l.from))); return left.length ? left : g; });
  const plain = groups.filter(g => g.length === 1 && !g[0].when).map(g => name(g[0]));
  return [...groups.filter(g => g.length === 1 && g[0].when).map(([l]) => `${name(l)}が「${l.when}」なら`),
    ...groups.filter(g => g.length > 1).map(g => (g.some(l => l.when) ? g.map(l => (l.when ? `${name(l)}が「${l.when}」になる` : `${name(l)}が終わる`)).join('か、') + 'と進める' : `${g.map(name).join('か')}の、どちらかのあと`)),
    plain.length && `${plain.join('')}のあと`].filter(Boolean).join('・');
}
// 手前の道がまだ決まっておらず、どちらか片方だけを待っているか
export const either = (s, n) => before(s, n).some(g => g.filter(l => !passed(s, l) && !isOff(s, find(s, l.from))).length > 1);
export function outline(s, now = Date.now()) {
  const word = { ready: '今できる', wait: '待ち', check: '中身は終わった', wish: 'いつか', off: '通らなかった道', habit: '習慣' };
  return tree(s).map(({ node: n, depth }) => {
    const st = status(s, n, now);
    const more = [n.top && 'いちばん大事', when(n), n.who, word[st], st === 'habit' && n.did === today(now) && '今日はやった', inInbox(s, n) && 'つなぐ前', n.done && n.result && `結果は「${n.result}」`, after(s, n)].filter(Boolean).join('・');
    return `${'  '.repeat(depth)}- [${st === 'done' ? 'x' : st === 'off' ? '-' : ' '}] ${n.title}${more ? `（${more}）` : ''}`;
  }).join('\n');
}

/* ---------- 地図の中身と、見ている状態を分ける ---------- */
// 本人が見る場所を変えたり、並べ直したりしても、中身は変わっていない
export const facts = n => JSON.stringify([n.title, n.in, n.kind, n.who, n.done, n.result, n.did, n.by, n.on, n.maybe, n.top, n.light]);
export const content = s => ({ nodes: Object.fromEntries(s.nodes.map(n => [n.id, [n.title, facts(n), n.touched, n.since, inInbox(s, n)]])), links: s.links.map(l => [l.from, l.to, l.sure, l.when ?? ''].join()).sort() });
export function differs(a, b) {
  const ids = uniq([...Object.keys(a.nodes), ...Object.keys(b.nodes)]).filter(i => JSON.stringify(a.nodes[i]) !== JSON.stringify(b.nodes[i]));
  const moved = [...a.links.filter(l => !b.links.includes(l)), ...b.links.filter(l => !a.links.includes(l))].flatMap(l => l.split(',').slice(0, 2));
  return uniq([...ids, ...moved]).map(i => (b.nodes[i] ?? a.nodes[i])?.[0]).filter(Boolean);
}

/* ---------- 置く ---------- */
// 座標のない考えだけを、同じ階の中に置く。人が場所で覚えているので、置いてあるものは動かさない
export function place(s) {
  for (const n of s.nodes) if (n.x === null || n.y === null) n.x = n.y = null;
  for (const level of uniq(s.nodes.map(n => n.in))) {
    const mates = inside(s, level).filter(n => !inInbox(s, n)), set = () => mates.filter(n => n.x !== null);
    const sway = (n, k, r) => ([...n.id].reduce((h, c) => (h * 31 + c.charCodeAt(0) * k) % 997, 7) / 997 - .5) * 2 * r;
    const put = (n, x, y) => {
      x += sway(n, 3, 50); y += sway(n, 7, 12);
      for (let i = 0; i < 400; i++) {
        const tx = x + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (W + GAP_X) / 2;
        if (set().every(m => Math.abs(m.x - tx) >= W + GAP_X - 1 || Math.abs(m.y - y) >= H + 16)) { x = tx; break; }
      }
      [n.x, n.y] = [x, y];
    };
    const on = (n, a, b) => s.links.filter(l => l[a] === n.id).map(l => find(s, l[b])).filter(m => mates.includes(m));
    for (let left; (left = mates.filter(n => n.x === null)).length;) {
      const ys = set().map(n => n.y);
      const n = left.find(m => on(m, 'to', 'from').some(k => k.x !== null)) ?? left.find(m => on(m, 'from', 'to').some(k => k.x !== null))
        ?? left.find(m => !on(m, 'to', 'from').length) ?? left[0];
      const pre = on(n, 'to', 'from').filter(m => m.x !== null), post = on(n, 'from', 'to').filter(m => m.x !== null);
      if (pre.length) put(n, pre[0].x, Math.min(...pre.map(m => m.y)) - H - GAP_Y);
      else if (post.length) put(n, post[0].x, Math.max(...post.map(m => m.y)) + H + GAP_Y);
      else put(n, ys.length % 2 ? 60 : -60, ys.length ? Math.max(...ys) + H + 20 : 0); // 横に並べず、狭い画面でも見える所へ
    }
  }
}

/* ---------- AIの返答を写しに当てる（元は変えない） ---------- */
export function applyOps(state, answer, now = Date.now()) {
  const s = structuredClone(state), ids = new Map(), changed = new Set();
  const ops = (Array.isArray(answer?.ops) ? answer.ops : []).filter(o => o && typeof o === 'object').slice(0, 80);
  // 番号で見つからなければ、同じ題名が1つだけあるときに限りそれとみなす
  const named = v => { const m = typeof v === 'string' ? s.nodes.filter(n => n.title === v.trim()) : []; return m.length === 1 ? m[0].id : null; };
  const wrong = [];
  const id = v => ids.get(v) ?? (find(s, v) ? v : named(v)), lost = [];
  const each = (op, fn) => { for (const o of ops) if (o.op === op) fn(o); };
  // 日付・大事さ・結果・終わり。add と update で同じように扱う
  const fill = (n, o) => {
    for (const k of ['by', 'on']) if (k in o) {
      const given = [o[k]].flat().filter(v => v !== null && v !== undefined && v !== ''), got = days_(given);
      if (got.length < uniq(given).length || (k === 'by' && got.length > 1)) wrong.push(`「${n.title}」の ${k} は YYYY-MM-DD の実在する日付にする`); else n[k] = k === 'by' ? got[0] ?? '' : got;
    }
    if ('maybe' in o) {
      const given = [o.maybe].flat().filter(v => v !== null && v !== undefined && v !== '');
      if (given.some(v => !span(v).ok)) wrong.push(`「${n.title}」の maybe は YYYY-MM-DD か、幅なら YYYY-MM-DD..YYYY-MM-DD（以降は YYYY-MM-DD..）にする`); else n.maybe = spans(given);
    } else if (n.on.length && 'on' in o) n.maybe = []; // 日が決まったら、候補は役目を終える
    if (typeof o.top === 'boolean') n.top = o.top;
    if (typeof o.done === 'boolean') { if (n.kind === 'habit') n.did = o.done ? today(now) : ''; else { n.done = o.done; if (!n.done) n.result = ''; } }
    if (text(o.result, 40) && n.kind !== 'habit') Object.assign(n, { result: text(o.result, 40), done: true });
    if (n.kind === 'habit') Object.assign(n, { done: false, result: '' });
  };
  const adds = [], told = new Set(), since = o => now - Math.min(365, Math.max(0, num(o.days) ?? 0)) * DAY; // 「先週頼んだ」なら、待ちはそこから数える
  each('add', o => {
    const title = text(o.title, 80); if (!title) return;
    const n = { id: newId(), title, kind: KINDS.includes(o.kind) ? o.kind : 'task', who: text(o.who, 40), in: null, via: null,
      done: false, result: '', did: '', by: '', on: [], maybe: [], top: false, light: !!o.light, said: '', x: null, y: null, touched: since(o), since: since(o) };
    if ('days' in o) told.add(n.id);
    fill(n, o);
    if (o.id) ids.set(o.id, n.id);
    s.nodes.push(n); changed.add(n.id); adds.push([n, o]);
  });
  let broken = 0, moved = 0;
  each('unlink', o => {
    const a = id(o.from), b = id(o.to), was = s.links.length;
    s.links = s.links.filter(l => !(l.from === a && l.to === b));
    if (s.links.length < was) { broken++; changed.add(a).add(b); }
  });
  for (const [n, o] of adds) { if (o.in && !(id(o.in) && moveInto(s, n.id, id(o.in)))) lost.push(n.title); const v = id(o.via); if (v && v !== n.id) n.via = v; reopen(s, n.id); }
  each('move', o => {
    const n = find(s, id(o.id)), into = o.in === null || o.in === '' ? null : id(o.in);
    if (!n || (o.in && !into)) { lost.push(n?.title ?? ''); return; }
    if (n.in !== into && !moveInto(structuredClone(s), n.id, into)) lost.push(n.title);
    if (n.in !== into && moveInto(s, n.id, into)) { moved++; changed.add(n.id); reopen(s, n.id); }
  });
  each('remove', o => { const x = id(o.id); if (x) { broken += 1 + (o.deep === true ? inside(s, x).length : 0); removeNode(s, x, o.deep === true); } });
  each('link', o => { const a = id(o.from), b = id(o.to); if (a && b && addLink(s, a, b, o.sure === true, o.when)) changed.add(a).add(b); else if (!s.links.some(l => l.from === a && l.to === b)) lost.push(find(s, b)?.title ?? find(s, a)?.title ?? ''); });
  each('update', o => {
    const n = find(s, id(o.id)); if (!n) return;
    if (text(o.title, 80)) n.title = text(o.title, 80);
    const was = [n.kind, n.done].join();
    if (KINDS.includes(o.kind)) n.kind = o.kind;
    if (typeof o.who === 'string') n.who = text(o.who, 40);
    if (typeof o.light === 'boolean') n.light = o.light;
    fill(n, o); reopen(s, n.id);
    n.touched = since(o); changed.add(n.id);
    if ('days' in o) { n.since = since(o); told.add(n.id); } else if (was !== [n.kind, n.done].join()) n.since = now;
  });
  begin(state, s, now, told);
  // 分かれ目は、どちらになったかが分からないと先へ進めない
  for (const x of changed) { const n = find(s, x), o = n?.done ? options(s, n) : []; if (o.length && !o.includes(n.result)) wrong.push(`「${n.title}」の result は ${o.map(t => `「${t}」`).join('か')}。分からなければ本人に聞く`); }
  if (id(answer?.focus)) s.focus = id(answer.focus);
  settle(s);
  // 話しかけのものは、増えた分と片づいた分だけを受け取る。言い忘れても消えない
  const list = v => (Array.isArray(v) ? v.map(id).filter(Boolean) : []), gone = new Set([s.focus, ...list(answer?.later_done)]);
  s.later = uniq([...s.later, ...list(answer?.later)]).filter(x => !gone.has(x) && !isClosed(s, find(s, x)));
  place(s);
  // つなぎ先のない考えに頭があっても、地図は今いた階のままにする
  const loose = !!s.focus && inInbox(s, find(s, s.focus));
  if (loose) { s.focus = find(s, state.focus)?.id ?? null; s.at = find(s, state.at)?.id ?? null; settle(s); }
  // 次の会話に渡す記録。仮の番号を残すと、AIが使い回して行き先を見失う
  const ops_ = ops.map(o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, ['id', 'in', 'via', 'from', 'to'].includes(k) ? id(v) ?? v : v])));
  return { ops: ops_, lost: uniq(lost), wrong: uniq(wrong), loose, state: s, changed: [...changed].filter(x => find(s, x)), propose: answer?.propose === true || broken >= 2 || broken + moved >= 3 };
}

const ago = d => Date.now() - d * DAY;
export const example = () => clean({
  v: 2, example: true, focus: 'reward', later: ['collect'],
  nodes: [
    { id: 'goal', title: '卒業研究' },
    { id: 'ethics', title: '倫理審査', in: 'goal' },
    { id: 'consent', title: '同意書を作る', in: 'ethics' },
    { id: 'reward', title: '謝礼の書き方を決める', in: 'consent', said: '謝礼って、金額まで書かないとだめなんだっけ' },
    { id: 'body', title: '文面を書く', in: 'consent' },
    { id: 'print', title: '印刷の部数を聞く', in: 'consent', light: true },
    { id: 'apply', title: '申請する', in: 'ethics' },
    { id: 'approve', title: '承認が下りる', kind: 'wait', who: '倫理委員会', in: 'ethics' },
    { id: 'prof', title: '先生に相談', in: 'goal' },
    { id: 'slack', title: 'Slackを送る', in: 'prof', done: true, touched: ago(5) },
    { id: 'reply', title: '返事が来る', kind: 'wait', who: '先生', in: 'prof', touched: ago(5) },
    { id: 'collect', title: 'データを集める', in: 'goal' },
    { id: 'paper', title: '卒業論文', in: 'goal' },
    { id: 'write', title: '書く', in: 'paper' },
    { id: 'review', title: 'チェックしてもらう', kind: 'wait', who: '先生', in: 'paper' },
    { id: 'fix', title: '第1回修正', in: 'paper' },
    { id: 'review2', title: 'チェックしてもらう', kind: 'wait', who: '先生', in: 'paper' },
    { id: 'fix2', title: '第2回修正', in: 'paper' },
    { id: 'slides', title: '中間発表のスライド' },
    { id: 'book', title: '図書館の本を返す', light: true },
    { id: 'trip', title: 'ひとりで海を見に行く', kind: 'wish' },
  ],
  links: [['reward', 'body'], ['consent', 'apply'], ['apply', 'approve'], ['slack', 'reply'], ['ethics', 'collect'], ['prof', 'collect', false],
    ['collect', 'paper'], ['write', 'review'], ['review', 'fix'], ['fix', 'review2'], ['review2', 'fix2']].map(([from, to, sure = true]) => ({ from, to, sure })),
});
