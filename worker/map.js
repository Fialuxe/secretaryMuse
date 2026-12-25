// 地図への操作。MCPからもAPIからも同じものを通る。Cloudflareに依存しない
import * as B from '../prototype/board.js';

const DAY = 864e5;
export const load = raw => { const s = raw ? B.clean(raw) : B.empty(); return s.example ? B.empty() : s; }; // 例は、本人の地図ではない

export function look(s, now = Date.now()) {
  const say = n => ({ id: n.id, title: n.title, within: B.around(s, n.id).map(p => p.title).join(' › ') || undefined });
  const is = st => s.nodes.filter(n => !B.inInbox(s, n) && B.status(s, n) === st);
  const here = B.find(s, s.focus) ?? B.find(s, s.at);
  return {
    outline: B.outline(s) || '（まだ何もない）',
    here: here ? { ...say(here), said: here.said || undefined } : null,
    can_do_now: is('ready').map(say),
    waiting: is('wait').map(n => ({ ...say(n), who: n.who || undefined, days: B.idleDays(n, now) })),
    all_parts_done_ask_if_finished: is('check').map(say),
    finished_in_last_7_days: s.nodes.filter(n => n.done && now - n.touched < 7 * DAY).map(say),
    not_connected_yet: s.nodes.filter(n => B.inInbox(s, n) && !n.done).map(say),
    nodes: s.nodes.map(n => ({ id: n.id, title: n.title, in: n.in ?? undefined, kind: n.kind, who: n.who || undefined, status: B.status(s, n), days_since_touched: B.idleDays(n, now) || undefined })),
    links: s.links, focus: s.focus, later: s.later,
  };
}

// 変えた結果を返すだけで、保存は呼ぶ側がする。save が無いときは、地図は変わっていない
export function change(s, input, now = Date.now()) {
  if (!Array.isArray(input?.ops) || !input.ops.length) return { ok: false, message: 'ops が空です。地図は変えていません。' };
  if (input.ops.length > 80) return { ok: false, message: '一度に変えられるのは80件までです。地図は変えていません。' };
  const r = B.applyOps(s, input, now);
  if (r.lost.length) return { ok: false, message: `地図は変えていません。${JSON.stringify(r.lost)} の id / in / from / to が見つからないか、輪になります。look_at_map の id か、同じ ops の add で付けた id を使ってください。` };
  if (!r.changed.length && r.state.nodes.length === s.nodes.length && r.state.links.length === s.links.length) return { ok: false, message: '変わる所がありませんでした。id を確かめてください。' };
  if (r.propose && input.confirmed !== true) return { ok: false, needs_confirmation: true, message: 'まだ変えていません。今の形を大きく組み替えるので、after を本人に見せて、良ければ confirmed: true を付けて同じ内容で呼んでください。', after: B.outline(r.state) };
  const at = B.find(r.state, r.state.focus), said = typeof input.said === 'string' ? input.said.replace(/\s+/g, ' ').trim().slice(-120) : '';
  if (at && said) at.said = said;
  r.state.rev = B.newId();
  const ended = r.changed.map(id => B.find(r.state, id)).filter(n => n.done && n.in).map(n => B.find(r.state, n.in)).find(p => B.status(r.state, p) === 'check');
  return { ok: true, save: r.state, message: ended ? `変えました。「${ended.title}」の中は全部終わりました。これで終わりか、本人に聞いてください。` : '変えました。' };
}
