import * as B from './board.js';
import { buildPrompt, draftPrompt } from './prompt.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const LABEL = { ready: '今できる', wait: '待ち', rest: 'まだ考えなくていい', done: '終わった' };
const KIND = { task: '自分がやること', wait: '相手を待つこと', goal: '目的', wish: 'いつかやりたいこと' };
const LS = 'atama-board-v1';

let S = B.example(), preview = null, fresh = new Set(), picked = null, joining = false, filter = null;
let sample = null, db = null, ready = false, busy = false, queue = [], recent = [], undo = [];
let cam = { x: 0, y: 0, z: 1 }, line = null, dragging = false, failed = '', neat = null, trayOpen = false;

/* ---------- 保存 ---------- */
let timer = 0, saving = false, dirty = false;
const note = t => { $('saved').textContent = t; };
function save() {
  if (!ready) return;
  S.rev = B.newId(); dirty = true;   clearTimeout(timer); timer = setTimeout(flush, 500);
}
async function flush() {
  if (saving) return;
  saving = true;
  const rev = S.rev;
  try {
    if (db) await db.doc('boards/main').set(structuredClone(S));
    else localStorage.setItem(LS, JSON.stringify(S));
    if (S.rev === rev) { dirty = false; note(''); }
  } catch { note('保存できませんでした。次の変更でもう一度試します'); }
  saving = false;
  if (dirty && S.rev !== rev) flush();
}
const limit = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
async function load() {
  if (window.claude?.use) {
    try {
      db = await limit(window.claude.use('db'), 12000);
      if (!db) throw 0;
      const snap = await limit(db.doc('boards/main').get(), 12000);
      if (!snap.exists && snap.metadata?.fromCache) throw 0;
      if (snap.exists) S = B.clean(snap.data());
      ready = true; note('');
      db.doc('boards/main').onSnapshot(d => {
        if (!d.exists || dirty || dragging || preview || busy) return;
        const next = d.data();
        if (next.rev !== S.rev) { S = B.clean(next); undo = []; render(); }
      }, () => {});
    } catch { db = null; note('保存先につながりません。ここでの変更は残らないので、開き直してください'); }
  } else {
    try { const t = localStorage.getItem(LS); if (t) S = B.clean(JSON.parse(t)); ready = true; } catch { note('この端末には保存できません'); }
  }
  picked = null; render(); home(); greet();
}

/* ---------- 変更 ---------- */
function change(fn) {
  undo.push(JSON.stringify(S)); if (undo.length > 40) undo.shift();
  fn(S); B.place(S); fresh = new Set(); save(); render();
}
function stepBack() {
  if (!undo.length) return;
  S = B.clean(JSON.parse(undo.pop())); fresh = new Set(); preview = null; picked = null;
  recent.push({ 本人: '（元に戻すを押した）' });
  tell('ひとつ前に戻しました。'); save(); render();
}
const join = (from, to) => {
  if (B.addLink(structuredClone(S), from, to)) {
    change(s => { B.addLink(s, from, to); const n = B.find(s, from); if (n.x === null) n.parent ??= to; });
    tell(`「${B.find(S, from).title}」が終わると「${B.find(S, to).title}」に進めます。`, true);
  } else { tell('そのつなぎ方だと、お互いを待ち続けてしまいます。'); render(); }
};

/* ---------- AI ---------- */
const act_ = (t, f, why) => ({ t, f, why });
function tell(reply, canUndo = false, heard = '', acts = [], draft = '') { line = { reply, canUndo, heard, acts, draft }; renderSay(); }
const ask = (reply, acts, draft) => tell(reply, false, '', acts, draft);

/* ---------- 迎える・確かめる・選ぶ ---------- */
function greet() {
  if (line) return;
  if (S.example) return ask('これは例です。', [act_('自分の頭の中を出す', wipe)]);
  if (!ready) return;
  const away = S.seen ? B.idleDays({ touched: S.seen }) : 0, here = B.find(S, S.focus), old = B.stale(S), wait = B.stalled(S)[0];
  const go = here ? [act_('続きから', () => { show(here.id); tell(`「${here.title}」の続きをどうぞ。`); $('words').focus(); })] : [];
  const askWait = wait && Date.now() - S.asked > 72e6;
  S.seen = Date.now();
  if (away >= 3) ask(`おかえりなさい。${away}日ぶりですね。${here ? `前は「${here.title}」の話で${here.said ? `「${here.said}」と言って` : '止まって'}いました。` : ''}`,
    [...go, ...(old.length ? [act_(`今も生きているか確かめる（${old.length}）`, () => sweep(old.map(n => n.id)))] : [])]);
  else if (askWait) { S.asked = Date.now(); nudge(wait.id); }
  else if (here && away >= 1) ask(`前は「${here.title}」の話で${here.said ? `「${here.said}」と言って` : '止まって'}いました。`, go);
  save();
}
function sweep(ids) {
  const n = B.find(S, ids[0]), rest = ids.slice(1);
  if (!n) return ids.length ? sweep(rest) : ask('これで今の状況に合いました。', [act_('今、取るなら', take)]);
  show(n.id);
  const then = fn => () => { change(fn); sweep(rest); };
  ask(`「${n.title}」は、まだ生きていますか？`, [
    act_('生きている', then(s => { B.find(s, n.id).touched = Date.now(); })),
    act_('終わった', then(s => { Object.assign(B.find(s, n.id), { done: true, touched: Date.now() }); })),
    act_('手放す', then(s => B.removeNode(s, n.id))), act_('ここまでにする', () => tell('残りはそのまま預かっています。'))]);
}
function nudge(id) {
  const n = B.find(S, id); if (!n) return;
  const d = B.idleDays(n); show(id);
  ask(`「${n.title}」は${d}日動いていません。何が引っかかっていそうですか？`, [
    act_('返事が来た', () => { change(s => { Object.assign(B.find(s, id), { done: true, touched: Date.now() }); }); tell('進めました。返事が思っていたのと違ったら、そのまま話してください。', true); }),
    ...(sample ? [act_('確認の文面を作る', () => draft(id))] : []),
    act_('まだ待つ', () => { change(s => { B.find(s, id).touched = Date.now(); }); tell('わかりました。預かっておきます。'); })]);
}
async function draft(id) {
  const n = B.find(S, id); tell('文面を考えています');
  const mine = line;
  try {
    const { text } = await limit(sample(draftPrompt(n, B.idleDays(n))), 60000);
    if (line === mine) ask('このまま送らず、直してから使ってください。', [act_('写す', () => copy(text.trim())), act_('送った', () => { change(s => { B.find(s, id).touched = Date.now(); }); tell('では、返事を待つところから数え直します。'); })], text.trim());
  } catch { if (line === mine) tell('文面を作れませんでした。少し後でもう一度どうぞ。'); }
}
async function copy(t) {
  try { await navigator.clipboard.writeText(t); note('写しました'); } catch { ask('自動で写せませんでした。長押しで選んでください。', [], t); }
}
function take() {
  if (preview) return;
  const pick = e => () => {
    const list = B.choices(S, e), none = act_('今日は取らない', () => tell('それで大丈夫です。待ちとつながりは、ここで預かっています。'));
    if (!list.length) return ask(B.stalled(S, 0).length ? '今は相手の番です。あなたが動かせるものはありません。' : '今できるものはありません。', []);
    ask(e === 'low' ? '取るとしたら、これひとつで十分です。' : '取れるのはこのあたりです。どれにしますか？', [
      ...list.map(({ node, next }) => act_(node.title, () => { goTo(node.id); tell(`「${node.title}」を手に取りました。`, false, '', [act_('終わった', () => finish(node.id))]); },
        next ? `終わると「${next.title}」に近づく` : '')), none]);
  };
  ask('今の調子は？', [act_('元気', pick('high')), act_('ふつう', pick('mid')), act_('疲れている', pick('low'))]);
}
function finish(id) {
  const was = new Set(S.nodes.filter(n => ['ready', 'wait'].includes(B.status(S, n))).map(n => n.id));
  change(s => { Object.assign(B.find(s, id), { done: true, touched: Date.now() }); s.later = s.later.filter(x => x !== id); });
  const opened = S.nodes.filter(n => ['ready', 'wait'].includes(B.status(S, n)) && !was.has(n.id));
  // 終わった考えに立ち止まらず、次に開いた所か、来た道をひとつ戻る
  if (S.focus === id) { S.focus = opened[0]?.id ?? B.find(S, id).parent ?? null; S.later = S.later.filter(x => x !== S.focus); save(); }
  fresh = new Set(opened.map(n => n.id)); render(); show(S.focus);
  tell(`「${B.find(S, id).title}」が終わりました。${opened.map(n => B.status(S, n) === 'wait' ? `「${n.title}」は相手の番です。` : `「${n.title}」に進めます。`).join('')}`, true);
}

async function speak(words) {
  words = words.trim(); if (!words) return;
  queue.push(words); pump();
}
async function pump() {
  if (busy || !queue.length) return;
  busy = true; failed = '';
  const words = queue.splice(0).join('\n');
  if (preview && preview.words) recent.push({ メモ: '前の組み直し案はまだ採用していない' });
  preview = null; tell('つないでいます', false, words); render();
  try {
    if (!sample) { drop(words); return; }
    const answer = await limit(sample.json(buildPrompt(S, words, recent), { cache: false }), 90000);
    if (!answer || typeof answer !== 'object') throw 0;
    const r = B.applyOps(S, answer), reply = String(answer.reply ?? '').slice(0, 400) || '置きました。';
    recent.push({ 本人: words, あなた: reply, ops: r.propose ? '提案のみ' : answer.ops }); recent = recent.slice(-8);
    if (r.propose && r.changed.length + S.nodes.length > 0) {
      preview = { state: r.state, words }; fresh = new Set(r.changed);
      tell(reply, false, words); render(); fit();
    } else {
      undo.push(JSON.stringify(S));
      S = r.state; const now = B.find(S, S.focus); if (now) now.said = words.replace(/\s+/g, ' ').slice(-120);
      fresh = new Set(r.changed); save();
      tell(reply, r.changed.length > 0, words); render(); if (!neat && B.find(S, S.focus)?.x != null) center(B.find(S, S.focus)); else show(S.focus);
    }
  } catch (e) {
    if (e?.code === 'not_granted') sample = null;
    failed = words;
    tell(e?.code === 'rate_limited' ? '少し混み合っています。言葉はここに残してあります。' : 'うまくつなげませんでした。言葉はここに残してあります。', false, words);
  } finally { busy = false; renderSay(); if (queue.length && !preview && !failed) pump(); }
}
// AIがいないときは、言葉をそのままインボックスに置く
function drop(words) {
  const list = words.split(/[\n。]+/).map(t => t.trim()).filter(Boolean);
  const r = B.applyOps(S, { ops: list.map(title => ({ op: 'add', title })) });
  undo.push(JSON.stringify(S)); S = r.state; fresh = new Set(r.changed); failed = ''; save();
  tell('そのまま置きました。ほかの考えに重ねるとつながります。', true); render();
}
function whereWasI() {
  const t = B.trail(S), here = t.at(-1);
  if (!here) return tell('まだ話の途中のものはありません。思いついたことからどうぞ。');
  const back = t.at(-2);
  tell(t.length > 2 ? `「${t[0].title}」の話から${t.slice(1, -1).map(n => `「${n.title}」`).join('、')}と進んで、今は「${here.title}」です。`
    : back ? `「${back.title}」の話から、今は「${here.title}」です。` : `「${here.title}」の話をしています。`);
  if (here.said) line.reply += `最後に「${here.said}」と言っていました。`;
  line.acts = [...(back ? [act_(`「${back.title}」に戻る`, () => goTo(back.id))] : []),
    ...S.later.map(id => B.find(S, id)).filter(n => n && !n.done && n !== back).slice(0, 3).map(n => act_(n.title, () => goTo(n.id), '話しかけのまま'))];
  renderSay();
  show(here.id);
}
function goTo(id) {
  if (preview || !B.find(S, id)) return;
  change(s => {
    const from = s.focus; s.focus = id; s.later = s.later.filter(x => x !== id);
    // 離れた話題がまだ終わっていなければ、話しかけとして残す
    if (from && from !== id && !B.find(s, from)?.done && !s.later.includes(from)) s.later.push(from);
  });
  const n = B.find(S, id); tell(`「${n.title}」の話に戻りました。${n.said ? `前は「${n.said}」と言っていました。` : ''}`);
  if (!neat && n.x !== null) center(n); else show(id);
}

/* ---------- 描く ---------- */
const view = () => preview?.state ?? S;
const at = n => neat?.get(n.id) ?? n;
// 終わって1週間たった考えはしまう。「終わった」を押すと出てくる
const tucked = (s, n) => n.done && n.kind !== 'goal' && filter !== 'done' && B.idleDays(n) >= 7 && !B.trail(s).includes(n);
function sub(s, n, st) {
  if (st === 'wait') { const d = B.idleDays(n); return (n.who ? n.who + '待ち' : '待ち') + (d ? ` ${d}日` : ''); }
  if (st === 'wish') return 'いつか';
  return st === 'done' ? '終わった' : st === 'ready' && n.kind !== 'goal' ? '今できる' : '';
}
function render() {
  const s = view(), mind = !neat && !preview, front = B.foreground(s), gone = preview ? S.nodes.filter(n => !B.find(s, n.id)) : [], held = document.activeElement?.dataset?.id;
  if (neat) neat = B.tidy(S);
  $('world').classList.toggle('mind', mind);
  $('pieces').replaceChildren(...[...s.nodes, ...gone].filter(n => n.x !== null && !tucked(s, n)).map(n => {
    const st = B.status(s, n), dead = gone.includes(n);
    const b = el('button', { className: 'item' }, el('span', {}, el('b', { textContent: n.title }), el('i', { textContent: dead ? '外す' : mind && n === front.next && st === 'rest' ? 'その次' : sub(s, n, st) })));
    b.dataset.id = n.id;
    b.classList.add(st);
    for (const [c, on] of [['goal', n.kind === 'goal'], ['here', s.focus === n.id], ['new', fresh.has(n.id)], ['gone', dead],
      ['target', picked === n.id], ['next', mind && n === front.next && s.focus !== n.id], ['near', mind && front.near.includes(n)],
      ['haze', mind && s.focus !== n.id && !front.near.includes(n)], ['clear', filter === st || fresh.has(n.id)], ['faint', filter && filter !== 'done' && filter !== st]]) b.classList.toggle(c, !!on);
    b.style.transform = `translate(${at(n).x}px,${at(n).y}px)`;
    return b;
  }));
  lines();
  const box = s.nodes.filter(n => n.x === null && !tucked(s, n)).sort((a, b) => (a.kind === 'wish') - (b.kind === 'wish'));
  $('box').hidden = !box.length; $('box').textContent = `つなぐ前 ${box.length}`; $('box').classList.toggle('new', box.some(n => fresh.has(n.id)));
  if (!box.length) trayOpen = false; $('tray').hidden = !trayOpen || (!!picked && !joining); $('box').setAttribute('aria-expanded', trayOpen);
  $('form').hidden = !!picked && !joining; $('blank').hidden = !!s.nodes.length;
  $('chips').replaceChildren(...(box.length ? box.map(n => {
    const b = el('button', { textContent: (n.done ? '済 ' : n.kind === 'wish' ? 'いつか：' : '') + n.title, className: (n.kind === 'wish' ? 'wish ' : '') + (fresh.has(n.id) ? 'new ' : '') + (s.focus === n.id ? 'here' : '') });
    b.dataset.id = n.id; return b;
  }) : ['つながりを待つ考えはありません']));
  $('crumbs').replaceChildren(...B.trail(s).slice(0, -1).map(n => el('button', { textContent: n.title, onclick: () => goTo(n.id) })));
  $('crumbs').scrollLeft = 1e5;
  const tally = {}; for (const n of s.nodes) if (n.kind !== 'goal' || !n.done) { const t = B.status(s, n); if (n.kind !== 'goal') tally[t] = (tally[t] || 0) + 1; }
  $('counts').replaceChildren(...Object.keys(LABEL).filter(k => tally[k] && (k !== 'done' || !preview)).map(k => {
    const b = el('button', { textContent: `${LABEL[k]} ${tally[k]}`, onclick: () => { filter = filter === k ? null : k; render(); } });
    b.setAttribute('aria-pressed', filter === k); return b;
  }));
  $('counts').hidden = !neat;
  $('undo').disabled = !undo.length || !!preview;
  renderSheet(); renderSay();
  if (held) document.querySelector(`[data-id="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
}
function lines() {
  const s = view(), out = [], had = new Set(S.links.map(l => l.from + '>' + l.to));
  for (const l of s.links) {
    // 頭の中では、線は今の考えの周りにだけ見える
    if (!neat && !preview && l.from !== s.focus && l.to !== s.focus && !(fresh.has(l.from) && fresh.has(l.to))) continue;
    const a = B.find(s, l.from), b = B.find(s, l.to);
    if (!a || !b || a.x === null || b.x === null || tucked(s, a) || tucked(s, b)) continue;
    const p = at(a), q = at(b), x1 = p.x + B.W / 2, y1 = p.y + 2, x2 = q.x + B.W / 2, y2 = q.y + B.H + 9, k = Math.max(30, Math.abs(y1 - y2) / 2);
    const c = [!l.sure && 'guess', B.status(s, b) === 'rest' && !a.done && B.status(s, a) === 'rest' && 'rest', preview && !had.has(l.from + '>' + l.to) && 'new'].filter(Boolean).join(' ');
    out.push(`<path class="${c}" d="M${x1} ${y1}C${x1} ${y1 - k} ${x2} ${y2 + k} ${x2} ${y2}"/><path class="tip" d="M${x2} ${y2 - 9}l7 12h-14z"/>`);
  }
  $('lines').innerHTML = out.join('');
}
let fade = 0;
function hush() { if (busy || preview || failed) return; line = null; renderSay(); }
function renderSay() {
  const box = $('say'); clearTimeout(fade);
  box.hidden = !line || (!!picked && !joining); if (box.hidden) { box.replaceChildren(); return; }
  let acts = line.acts ?? [];
  if (preview) acts = [act_('この形にする', accept), act_('今のまま', refuse)];
  else if (failed && !busy) acts = [act_('もう一度', () => { const w = failed; failed = ''; speak(w); }), act_('そのまま置く', () => drop(failed))];
  else if (line.canUndo && undo.length) acts = [...acts, act_('違う、戻す', stepBack)];
  const words = el('span', { textContent: line.reply, onclick: () => words.classList.toggle('all') });
  box.replaceChildren(words, ...(line.draft ? [el('pre', { textContent: line.draft })] : []),
    ...(acts.length ? [el('div', { className: 'acts' }, ...acts.map(a => el('button', { onclick: a.f }, a.t, ...(a.why ? [el('small', { textContent: a.why })] : []))))] : []));
  box.classList.toggle('one', acts.length < 2 && !line.draft);
  if (busy || preview || failed) return;
  if (line.acts?.length || line.draft) { const x = el('button', { className: 'x', textContent: '×', onclick: hush }); x.setAttribute('aria-label', '閉じる'); box.append(x); }
  else fade = setTimeout(hush, line.canUndo ? 9000 : 6000); // 答えを求めない一言は、自分から消える
}
let shown = null, more = false;
function renderSheet() {
  const n = !preview && B.find(S, picked), box = $('sheet');
  box.hidden = !n; if (!n) { shown = null; joining = false; return; }
  const key = JSON.stringify([n, S.links, joining, S.focus]); if (shown === key) return; shown = key;
  const me = () => B.find(S, n.id), link = l => S.links.find(x => x.from === l.from && x.to === l.to);
  const title = el('input', { id: 'title', value: n.title, onchange: e => { const v = e.target.value.trim(); if (v) change(() => { me().title = v.slice(0, 80); }); } });
  title.setAttribute('aria-label', '名前');
  const act = (textContent, onclick) => el('button', { textContent, onclick });
  const near = S.links.filter(l => l.from === n.id || l.to === n.id).map(l => {
    const other = B.find(S, l.from === n.id ? l.to : l.from);
    return el('li', {}, el('span', { textContent: (l.from === n.id ? `終わると「${other.title}」に進める` : `先に「${other.title}」が必要`) + (l.sure ? '' : '（AIの推測）') }),
      ...(l.sure ? [] : [act('合っている', () => change(() => { link(l).sure = true; }))]),
      act('切る', () => change(s => { s.links = s.links.filter(x => x !== link(l)); })));
  });
  const kind = el('select', { id: 'kind', onchange: e => { const v = e.target.value; change(() => { me().kind = v; }); } }, ...Object.entries(KIND).map(([value, textContent]) => el('option', { value, textContent, selected: value === n.kind })));
  kind.setAttribute('aria-label', '種類');
  if (joining) return box.replaceChildren(el('div', { className: 'row' }, `「${n.title}」が終わると進めるものを選んでください`, act('やめる', () => { joining = false; render(); })));
  box.replaceChildren(el('div', { className: 'row' }, title, act('閉じる', () => { picked = null; render(); })),
    el('div', { className: 'row' },
      act(n.done ? '終わっていない' : '終わった', () => { if (n.done) change(() => { Object.assign(me(), { done: false, touched: Date.now() }); }); else { picked = null; finish(n.id); } }),
      act('ここから話す', () => { picked = null; goTo(n.id); $('words').focus(); }),
      act('つなげる', () => { joining = true; render(); })),
    el('details', { open: more, ontoggle: e => { more = e.target.open; } }, el('summary', { textContent: 'つながりと種類' }),
      el('div', { className: 'row' }, kind, act('消す', () => { const t = n.title; picked = null; change(s => B.removeNode(s, n.id)); tell(`「${t}」を消しました。`, true); })),
      el('ul', {}, ...near)));
}

/* ---------- 視点 ---------- */
function look() {
  $('world').style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.z})`;
  $('world').classList.toggle('far', cam.z < .68);
}
function fit() {
  const on = view().nodes.filter(n => n.x !== null && !tucked(view(), n)).map(at), r = $('board').getBoundingClientRect(); if (!on.length) { cam = { x: r.width / 2 - 86, y: 80, z: 1 }; return look(); }
  const x0 = Math.min(...on.map(n => n.x)), x1 = Math.max(...on.map(n => n.x)) + B.W, y0 = Math.min(...on.map(n => n.y)), y1 = Math.max(...on.map(n => n.y)) + B.H;
  const z = Math.max(.3, Math.min(1.1, (r.width - 32) / (x1 - x0), (r.height - 150) / (y1 - y0)));
  cam = { z, x: (r.width - (x0 + x1) * z) / 2, y: 62 + (r.height - 150 - (y1 - y0) * z) / 2 - y0 * z }; look();
}
// ふだんは「今ここ」の周りを、読める大きさで見せる
function home() { fit(); const n = B.find(S, S.focus); if (!neat && n && n.x !== null) { cam.z = $('board').clientWidth < 600 ? .78 : 1; center(n); } }
function center(n) {
  const r = $('board').getBoundingClientRect();
  $('world').classList.add('glide'); setTimeout(() => $('world').classList.remove('glide'), 500);
  cam.x = r.width / 2 - (at(n).x + B.W / 2) * cam.z; cam.y = r.height * .62 - (at(n).y + B.H / 2) * cam.z; look();
}
// 見えているなら動かさない。見えないときだけ寄せる
function show(id) {
  const n = B.find(view(), id); if (!n || n.x === null) return;
  const r = $('board').getBoundingClientRect(), x = at(n).x * cam.z + cam.x, y = at(n).y * cam.z + cam.y;
  if (x >= 0 && y >= 56 && x + B.W * cam.z <= r.width && y + B.H * cam.z <= r.height && cam.z >= .5) return;
  cam.z = Math.max(cam.z, .7); center(n);
}
const zoom = (f, px, py) => { const z = Math.min(2, Math.max(.25, cam.z * f)), k = z / cam.z; cam = { z, x: px - (px - cam.x) * k, y: py - (py - cam.y) * k }; look(); };

/* ---------- 手で動かす ---------- */
const pts = new Map(); let act = null;
const under = (x, y, not) => [...document.querySelectorAll('.item:not(.gone)')].find(k => {
  if (k.dataset.id === not) return false;
  const r = k.getBoundingClientRect(); return x > r.left && x < r.right && y > r.top && y < r.bottom;
});
function tap(id) {
  if (preview) return;
  if (joining && picked && picked !== id) { const from = picked; joining = false; picked = null; return join(from, id); }
  picked = picked === id ? null : id; joining = false; render(); if (picked) show(id);
}
function down(e) {
  if (e.button || e.target.closest('#counts,#say')) return;
  const box = $('board'), piece = e.target.closest('.item');
  pts.set(e.pointerId, [e.clientX, e.clientY]); box.setPointerCapture(e.pointerId);
  if (pts.size === 2) { if (act?.piece) render(); act = { pinch: true }; return; }
  const n = piece && !preview && B.find(S, piece.dataset.id);
  act = { sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, piece: n ? piece : null, n, moved: false };
}
function move(e) {
  if (!pts.has(e.pointerId) || !act) return;
  const r = $('board').getBoundingClientRect();
  if (act.pinch) {
    const [a, b] = [...pts.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]), m0 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    const [c, d] = [...pts.values()]; if (!d) return;
    const m = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2]; cam.x += m[0] - m0[0]; cam.y += m[1] - m0[1];
    return zoom(Math.hypot(c[0] - d[0], c[1] - d[1]) / (d0 || 1), m[0] - r.left, m[1] - r.top);
  }
  const dx = e.clientX - act.sx, dy = e.clientY - act.sy;
  if (!act.moved && Math.hypot(dx, dy) < 7) return;
  act.moved = dragging = true;
  if (!act.n) { cam.x = act.cx + dx; cam.y = act.cy + dy; return look(); }
  act.x = at(act.n).x + dx / cam.z; act.y = at(act.n).y + dy / cam.z;
  act.piece.classList.add('drag'); act.piece.style.transform = `translate(${act.x}px,${act.y}px)`;
  const t = under(e.clientX, e.clientY, act.n.id);
  if (t !== act.over) { act.over?.classList.remove('target'); t?.classList.add('target'); act.over = t; }
}
function up(e) {
  if (!pts.delete(e.pointerId) || !act) return;
  const a = act; act = pts.size ? { pinch: false, ...a, n: null, piece: null, sx: [...pts.values()][0][0], sy: [...pts.values()][0][1], cx: cam.x, cy: cam.y, moved: true } : null;
  dragging = false;
  if (a.pinch) return;
  if (e.type === 'pointercancel') return render();
  if (!a.moved) { if (a.n) tap(a.n.id); else if (picked) { picked = null; render(); } else hush(); return; }
  if (!a.n) return;
  // 重ねたらつながる。それ以外は置いた場所に残る
  if (a.over) { const to = a.over.dataset.id; if (S.links.some(l => l.from === a.n.id && l.to === to)) return render(); return join(a.n.id, to); }
  if (neat) return render();
  change(s => { Object.assign(B.find(s, a.n.id), { x: a.x, y: a.y }); });
}
$('board').addEventListener('pointerdown', down);
$('board').addEventListener('pointermove', move);
for (const t of ['pointerup', 'pointercancel']) $('board').addEventListener(t, up);
$('board').addEventListener('click', e => { const k = e.target.closest('.item'); if (k && e.detail === 0) tap(k.dataset.id); });
$('board').addEventListener('wheel', e => { e.preventDefault(); const r = $('board').getBoundingClientRect(); zoom(Math.exp(-e.deltaY * .0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });

// インボックスから地図へ
let pull = null, justPulled = false;
$('chips').addEventListener('pointerdown', e => { const c = e.target.closest('[data-id]'); if (c && !preview && !e.button) pull = { id: c.dataset.id, t: c.textContent, x: e.clientX, y: e.clientY, p: e.pointerId }; });
addEventListener('pointermove', e => {
  if (!pull || e.pointerId !== pull.p) return;
  if (!pull.g) { if (Math.hypot(e.clientX - pull.x, e.clientY - pull.y) < 9) return; pull.g = document.body.appendChild(el('div', { id: 'ghost', textContent: pull.t })); dragging = true; }
  pull.g.style.left = e.clientX + 'px'; pull.g.style.top = e.clientY + 'px';
  const t = under(e.clientX, e.clientY); if (t !== pull.over) { pull.over?.classList.remove('target'); t?.classList.add('target'); pull.over = t; }
});
const release = e => {
  if (!pull || e.pointerId !== pull.p) return; const p = pull; pull = null; p.g?.remove(); dragging = false;
  if (!p.g) return; justPulled = true; setTimeout(() => { justPulled = false; }, 50);
  if (p.over && e.type === 'pointerup') join(p.id, p.over.dataset.id); else p.over?.classList.remove('target');
  const r = $('board').getBoundingClientRect();
  if (!neat && !p.over && e.type === 'pointerup' && e.clientY > r.top && e.clientY < r.bottom) change(s => { Object.assign(B.find(s, p.id), { x: (e.clientX - r.left - cam.x) / cam.z - B.W / 2, y: (e.clientY - r.top - cam.y) / cam.z - B.H }); });
};
addEventListener('pointerup', release); addEventListener('pointercancel', release);
$('chips').addEventListener('click', e => { const c = e.target.closest('[data-id]'); if (c && !justPulled) tap(c.dataset.id); });

/* ---------- 入力 ---------- */
const words = $('words');
$('box').onclick = () => { trayOpen = !trayOpen; render(); };
$('menu').addEventListener('click', e => { if (e.target.closest('button')) $('menu').open = false; });
addEventListener('pointerdown', e => { if (!e.target.closest('#menu')) $('menu').open = false; });
const grow = () => { words.style.height = 'auto'; words.style.height = Math.min(140, words.scrollHeight + 3) + 'px'; };
const submit = () => { const t = words.value; words.value = ''; grow(); speak(t); };
words.addEventListener('input', grow);
words.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && matchMedia('(hover:hover)').matches) { e.preventDefault(); submit(); } });
$('form').addEventListener('submit', e => { e.preventDefault(); submit(); });
$('undo').onclick = stepBack; $('tidy').onclick = () => { if (preview) return; neat = neat ? null : B.tidy(S); filter = null; $('tidy').textContent = neat ? '頭の中に戻る' : '整理して見る'; render(); home(); }; $('lost').onclick = whereWasI; $('take').onclick = take; $('copy').onclick = () => copy(B.outline(S));
$('fresh').onclick = wipe;
function wipe() { change(s => Object.assign(s, B.empty())); picked = null; recent = []; tell('まっさらにしました。頭にあることを、順番を気にせずどうぞ。'); render(); fit(); words.focus(); }
function accept() { undo.push(JSON.stringify(S)); S = preview.state; preview = null; setTimeout(home); recent.push({ 本人: '（組み直し案を採用した）' }); save(); tell('この形にしました。', true); render(); show(S.focus); if (queue.length) pump(); }
function refuse() { preview = null; setTimeout(home); fresh = new Set(); recent.push({ 本人: '（組み直し案を採用しなかった）' }); tell('今のままにしました。'); render(); if (queue.length) pump(); }
addEventListener('keydown', e => { if (e.key === 'Escape') { $('menu').open = false; if (picked) { picked = null; render(); } else hush(); } if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !/INPUT|TEXTAREA/.test(e.target.tagName) && !preview) { e.preventDefault(); stepBack(); } });
let width = 0; const ro = new ResizeObserver(() => { const w = $('board').clientWidth; if (w !== width) { width = w; home(); } else if (!preview && !dragging) show(picked ?? S.focus); }); ro.observe($('board'));

async function voice() {
  const d = await window.claude.use('dictation'); if (!d) return;
  const mic = $('mic'); let on = false, base = '', heard = false; mic.hidden = false;
  d.onPartial(({ text }) => { words.value = base + text; grow(); });
  d.onFinal(({ text }) => { heard = true; base += text; words.value = base; grow(); });
  d.onState(({ state }) => {
    on = state !== 'idle'; mic.textContent = on ? '話し終えた' : '話す'; mic.setAttribute('aria-pressed', on);
    if (!on && heard) { heard = false; submit(); }
  });
  mic.onclick = () => { if (on) return void d.stop(); base = words.value; heard = false; d.start().catch(e => { if (e?.code === 'not_granted') mic.hidden = true; tell('マイクを使えませんでした。文字でもどうぞ。'); }); };
}
function start(kept = {}) {
  if (kept.words) { words.value = kept.words; grow(); }
  window.claude?.hot?.snapshot?.(() => ({ words: [failed, ...queue, words.value].filter(Boolean).join('\n') }));
  render(); home(); load();
  if (window.claude?.use) { window.claude.use('sample').then(s => { sample = s; }).catch(() => {}); voice().catch(() => {}); }
}
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
