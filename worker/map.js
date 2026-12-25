// 地図への操作。MCPからもAPIからも同じものを通る。Cloudflareに依存しない
import * as B from '../prototype/board.js';

const DAY = 864e5;
export const load = raw => { const s = raw ? B.clean(raw) : B.empty(); return s.example ? B.empty() : s; }; // 例は、本人の地図ではない

export function look(s, now = Date.now()) {
  const say = n => ({ id: n.id, title: n.title, within: B.around(s, n.id).map(p => p.title).join(' › ') || undefined });
  const is = st => s.nodes.filter(n => B.status(s, n, now) === st);
  const here = B.find(s, s.focus) ?? B.find(s, s.at), day = B.today(now);
  const until = n => { const d = B.due(s, n, now); return { most_important: B.isTop(s, n) || undefined, due: d?.date, days_left: d?.left, due_because: d && d.node !== n ? d.node.title : undefined }; };
  return {
    today: `${day}（${'日月火水木金土'[new Date(day).getUTCDay()]}）`,
    outline: B.outline(s, now) || '（まだ何もない）',
    here: here ? { ...say(here), said: here.said || undefined } : null,
    can_do_now: is('ready').sort((a, b) => B.sooner(s, a, b, now)).map(n => ({ ...say(n), ...until(n) })),
    waiting: is('wait').sort((a, b) => B.sooner(s, a, b, now)).map(n => ({ ...say(n), who: n.who || undefined, days: B.waitDays(n, now), ...until(n) })),
    undecided: s.nodes.filter(n => !B.isClosed(s, n) && B.options(s, n).length).map(n => ({ ...say(n), options: B.options(s, n).map(o => ({ result: o, leads_to: s.links.filter(l => l.from === n.id && l.when === o).map(l => B.find(s, l.to).title) })) })),
    dates: B.dated(s, now).map(({ date, how, text, left, node }) => ({ date, text, days_left: left, how, ...say(node) })),
    same_day: B.clashes(s, now).map(c => ({ date: c.date, kind: c.kind, items: c.items.map(d => `${d.node.title}（${d.how}）`) })),
    habits: is('habit').map(n => ({ ...say(n), done_today: n.did === day })),
    all_parts_done_ask_if_finished: is('check').map(say),
    finished_in_last_7_days: s.nodes.filter(n => n.done && now - n.touched < 7 * DAY).map(n => ({ ...say(n), result: n.result || undefined })),
    not_connected_yet: s.nodes.filter(n => B.inInbox(s, n) && !n.done).map(say),
    nodes: s.nodes.map(n => ({ id: n.id, title: n.title, in: n.in ?? undefined, kind: n.kind, who: n.who || undefined, by: n.by || undefined, on: n.on.length ? n.on : undefined, maybe: n.maybe.length ? n.maybe : undefined, after: B.after(s, n) || undefined, top: n.top || undefined, result: n.result || undefined, status: B.status(s, n, now), days_since_touched: B.idleDays(n, now) || undefined })),
    links: s.links, focus: s.focus, later: s.later,
  };
}

// 変えた結果を返すだけで、保存は呼ぶ側がする。save が無いときは、地図は変わっていない
export function change(s, input, now = Date.now()) {
  if (!Array.isArray(input?.ops) || !input.ops.length) return { ok: false, message: 'ops が空です。地図は変えていません。' };
  if (input.ops.length > 80) return { ok: false, message: '一度に変えられるのは80件までです。地図は変えていません。' };
  const r = B.applyOps(s, input, now);
  if (r.lost.length) return { ok: false, message: `地図は変えていません。${JSON.stringify(r.lost)} の id / in / from / to が見つからないか、輪になります。look_at_map の id か、同じ ops の add で付けた id を使ってください。` };
  if (r.wrong.length) return { ok: false, message: `地図は変えていません。${r.wrong.join('。')}。` };
  if (!r.changed.length && r.state.nodes.length === s.nodes.length && r.state.links.length === s.links.length) return { ok: false, message: '変わる所がありませんでした。id を確かめてください。' };
  if (r.propose && input.confirmed !== true) return { ok: false, needs_confirmation: true, message: 'まだ変えていません。今の形を大きく組み替えるので、after を本人に見せて、良ければ confirmed: true を付けて同じ内容で呼んでください。', after: B.outline(r.state) };
  const at = r.loose ? null : B.find(r.state, r.state.focus), said = typeof input.said === 'string' ? input.said.replace(/\s+/g, ' ').trim().slice(-120) : '';
  if (at && said) at.said = said;
  r.state.rev = B.newId();
  const ended = r.changed.map(id => B.find(r.state, id)).filter(n => n.in).map(n => B.find(r.state, n.in)).find(p => B.status(r.state, p) === 'check');
  return { ok: true, save: r.state, message: ['変えました。', ended && `「${ended.title}」の中は全部終わりました。これで終わりか、本人に聞いてください。`,
    r.loose && 'focus は動かしていません。どこにもつながっていない考えには置けないので、in で入れるか link してから指定してください。'].filter(Boolean).join('') };
}

// 直前の変更だけを取り消す。本人が見る場所や並べ方を変えただけなら戻せる。中身を変えていたら、それを消さないように断る
export function back(before, made, now) {
  const past = B.clean(before), changed = B.differs(made, B.content(now));
  if (changed.length) return { ok: false, message: `戻していません。その後に本人が画面で ${changed.slice(0, 5).map(t => `「${t}」`).join('')} を変えていて、それも消えてしまうためです。直したい所だけ change_map で変えてください。` };
  for (const n of past.nodes) { const m = B.find(now, n.id); if (m && m.in === n.in && m.x !== null && n.x !== null) Object.assign(n, { x: m.x, y: m.y }); }
  if (now.at === null || B.find(past, now.at)) { past.at = now.at; past.focus = B.find(past, now.focus) ? now.focus : null; B.settle(past); }
  past.rev = B.newId();
  return { ok: true, save: past, message: 'ひとつ前に戻しました。' };
}
export const mark = s => JSON.stringify(B.content(s));
