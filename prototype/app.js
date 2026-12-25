import * as B from './board.js';
import { buildPrompt, draftPrompt } from './prompt.js';
import { remote } from './remote.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const KIND = { task: '自分がやること', wait: '相手を待つこと', wish: 'いつかやりたいこと', habit: '続けること' };
const LS = 'atama-board-v1';

let S = B.example(), preview = null, fresh = new Set(), picked = null, joining = false;
let sample = null, db = null, ready = false, busy = false, queue = [], recent = [], undo = [];
let cam = { x: 0, y: 0, z: 1 }, line = null, dragging = false, planting = null, failed = '', whole = false, trayOpen = false;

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
// ほか（ミューズや別の端末）で変わった地図を受け取る。見ている景色は動かさず、変わった所だけ示す
function receive(next) {
  const old = S, was = new Map(old.nodes.map(n => [n.id, B.facts(n)]));
  const kept = level().filter(n => !B.isClosed(S, n));
  S = B.clean(next); undo = []; picked = null; dirty = false;
  fresh = new Set(S.nodes.filter(n => was.get(n.id) !== B.facts(n)).map(n => n.id));
  const inner = [...fresh].map(id => B.around(S, id).find(n => n.in === old.at)).filter(Boolean);
  if (old.example) return;
  if (kept.length > 1 && (old.at === null || B.find(S, old.at))) {
    const now = B.find(S, S.focus), to = now && (now.in === old.at ? now : B.around(S, now.id).find(n => n.in === old.at)); // その階から見える包み
    S.at = old.at; S.focus = (to ?? B.find(S, old.focus))?.id ?? null; B.settle(S);
  }
  for (const n of inner) fresh.add(n.id);
}
async function load() {
  const away = window.claude?.use ? null : await limit(remote(now => { receive(now); tell('ほかで先に変わっていたので、新しい方を出しました。今の変更はもう一度お願いします。'); render(); }), 120000).catch(() => false);
  if (away === false) note('保存先につながりません。ここでの変更は残らないので、開き直してください');
  else if (window.claude?.use || away) {
    try {
      db = away ?? await limit(window.claude.use('db'), 12000);
      if (!db) throw 0;
      const snap = await limit(db.doc('boards/main').get(), 12000);
      if (!snap.exists && snap.metadata?.fromCache) throw 0;
      if (snap.exists) {
        const old = snap.data();
        if (old.v !== 2) await limit(db.doc('boards/before-v2').set(structuredClone(old)), 12000); // 形を変える前の写し
        S = B.clean(old);
      }
      ready = true; note('');
      db.doc('boards/main').onSnapshot(d => {
        if (!d.exists || dirty || dragging || planting || preview || busy) return false;
        const next = d.data();
        if (next.rev !== S.rev) { receive(next); render(); }
      }, () => {});
    } catch { db = null; note('保存先につながりません。ここでの変更は残らないので、開き直してください'); }
  } else {
    try { const t = localStorage.getItem(LS); if (t) { if (JSON.parse(t).v !== 2) localStorage.setItem(LS + '-before', t); S = B.clean(JSON.parse(t)); } ready = true; } catch { note('この端末には保存できません'); }
  }
  picked = null; render(); home(); greet();
}

/* ---------- 変更 ---------- */
function change(fn) {
  const was = structuredClone(S);
  undo.push(JSON.stringify(S)); if (undo.length > 40) undo.shift();
  fn(S); B.begin(was, S); B.place(S); fresh = new Set(); save(); render();
}
function stepBack() {
  if (!undo.length) return;
  S = B.clean(JSON.parse(undo.pop())); fresh = new Set(); preview = null; picked = null;
  recent.push({ 本人: '（元に戻すを押した）' });
  tell('ひとつ前に戻しました。'); save(); render();
}
// 見ている場所が変わるだけの移動は、「元に戻す」の対象にしない
function visit(fn) { fn(S); B.settle(S); picked = null; fresh = new Set(); save(); render(); home(); }
const t_ = id => `「${B.find(S, id).title}」`;
const tangle = () => { tell('その形だと、お互いを待ち続けてしまいます。'); render(); };
function join(from, to) {
  const trial = structuredClone(S);
  if (B.find(trial, from).in !== B.find(trial, to).in && B.inInbox(trial, B.find(trial, from))) B.moveInto(trial, from, B.find(trial, to).in);
  if (B.find(trial, from).in !== B.find(trial, to).in && B.inInbox(trial, B.find(trial, to))) B.moveInto(trial, to, B.find(trial, from).in);
  if (!B.addLink(trial, from, to)) return tangle();
  change(() => { S = trial; }); tell(`${t_(from)}のあとに${t_(to)}。`, true);
}
function putIn(id, into) {
  const trial = structuredClone(S);
  if (!B.moveInto(trial, id, into)) return tangle();
  if (into) B.reopen(trial, id);
  B.settle(trial);
  if (S.focus === id) trial.at = S.at;
  if (S.focus === id) trial.focus = null;
  change(() => { S = trial; }); tell(into ? `${t_(id)}を${t_(into)}の中に入れました。` : `${t_(id)}を外に出しました。`, true);
}
// 重ねただけでは「前・あと・中」のどれか決められないので、一度だけ聞く
function meet(id, on) {
  render();
  ask(`${t_(id)}は${t_(on)}の…`, [act_('前', () => join(id, on)), act_('あと', () => join(on, id)), act_('中', () => putIn(id, on))]);
}

/* ---------- AI ---------- */
const act_ = (t, f, why) => ({ t, f, why });
function tell(reply, canUndo = false, heard = '', acts = [], draft = '') { line = { reply, canUndo, heard, acts, draft }; renderSay(); }
const ask = (reply, acts, draft) => tell(reply, false, '', acts, draft);

/* ---------- 迎える・確かめる・選ぶ ---------- */
function greet() {
  if (line) return;
  if (S.example) return ask('話すとこうなる、という例です。', [act_('自分の頭の中を出す', wipe)]);
  if (!ready) return;
  const away = S.seen ? B.idleDays({ touched: S.seen }) : 0, here = B.find(S, S.focus), old = B.stale(S), wait = B.stalled(S)[0];
  const go = here ? [act_('続きから', () => { home(); tell(`「${here.title}」の続きをどうぞ。`); $('words').focus(); })] : [];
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
  reveal(n.id);
  const then = fn => () => { change(fn); sweep(rest); };
  ask(`「${n.title}」は、まだ生きていますか？`, [
    act_('生きている', then(s => { B.find(s, n.id).touched = Date.now(); })),
    act_('終わった', B.options(S, n).length ? () => finish(n.id) : then(s => { Object.assign(B.find(s, n.id), { done: true, touched: Date.now() }); })),
    act_('手放す', then(s => B.removeNode(s, n.id, true))), act_('ここまでにする', () => tell('残りはそのまま預かっています。'))]);
}
function nudge(id) {
  const n = B.find(S, id); if (!n) return;
  const d = B.waitDays(n); reveal(id);
  ask(`「${n.title}」は${d}日待っています。何が引っかかっていそうですか？`, [
    act_('返事が来た', () => { finish(id); if (line && !B.options(S, n).length) line.reply += '思っていた返事と違ったら、そのまま話してください。'; renderSay(); }),
    ...(sample ? [act_('確認の文面を作る', () => draft(id))] : []),
    act_('まだ待つ', () => { change(s => { B.find(s, id).touched = Date.now(); }); tell('わかりました。預かっておきます。'); })]);
}
async function draft(id) {
  const n = B.find(S, id); tell('文面を考えています');
  const mine = line;
  try {
    const { text } = await limit(sample(draftPrompt(n, B.waitDays(n))), 60000);
    if (line === mine) ask('このまま送らず、直してから使ってください。', [act_('写す', () => copy(text.trim())), act_('送った', () => { change(s => { Object.assign(B.find(s, id), { touched: Date.now(), since: Date.now() }); }); tell('では、返事を待つところから数え直します。'); })], text.trim());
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
    const near = d => d && `${d.node === list.find(x => x.due === d).node ? '' : `「${d.node.title}」が`}${d.left < 0 ? `${-d.left}日過ぎている` : d.left ? `あと${d.left}日` : '今日'}`;
    ask(e === 'low' ? '取るとしたら、これひとつで十分です。' : '取れるのはこのあたりです。どれにしますか？', [
      ...list.map(({ node, next, within, due }) => act_(node.title, () => { goTo(node.id); tell(`「${node.title}」を手に取りました。`, false, '', [act_('終わった', () => finish(node.id))]); },
        [near(due), within && `「${within.title}」の中`, next && `終わると「${next.title}」に近づく`].filter(Boolean).join('。'))), none]);
  };
  ask('今の調子は？', [act_('元気', pick('high')), act_('ふつう', pick('mid')), act_('疲れている', pick('low'))]);
}
function finish(id, result = '') {
  const it = B.find(S, id), ways = B.options(S, it);
  if (it.kind === 'habit') { const did = it.did === B.today() ? '' : B.today(); change(s => { B.find(s, id).did = did; }); return tell(did ? `「${it.title}」、今日の分はできました。` : `「${it.title}」を今日はまだに戻しました。`, true); }
  // 分かれ目は、どちらになったかで先が変わる
  if (ways.length && !result) return ask(`「${it.title}」は、どうなりましたか？`, ways.map(w => act_(w, () => finish(id, w), S.links.filter(l => l.from === id && l.when === w).map(l => t_(l.to)).join('') + 'へ')));
  const live = () => S.nodes.filter(n => ['ready', 'wait'].includes(B.status(S, n)));
  const was = new Set(live().map(n => n.id)), title = B.find(S, id).title;
  change(s => { Object.assign(B.find(s, id), { done: true, result, touched: Date.now() }); s.later = s.later.filter(x => x !== id); });
  const opened = live().filter(n => !was.has(n.id));
  const mate = opened.find(n => n.in === B.find(S, id).in);
  if (S.focus === id) { S.focus = mate?.id ?? null; save(); }
  if (S.at === id) { S.at = B.find(S, id).in; S.focus = null; save(); }
  fresh = new Set(opened.map(n => n.id)); render(); home();
  if (askWhole(B.find(S, id).in)) return;
  tell(`「${title}」が終わりました。${opened.slice(0, 2).map(n => B.status(S, n) === 'wait' ? `「${n.title}」は相手の番です。` : `「${n.title}」に進めます。`).join('')}`, true);
  // この階が待ちだけになったら、よそで今できることを1つだけ見せる
  const other = B.choices(S, 'mid')[0]?.node;
  if (other && !B.inside(S, S.at).some(n => B.status(S, n) === 'ready')) { line.acts = [act_(`今できるのは「${other.title}」`, () => goTo(other.id))]; renderSay(); }
}
// 中身が全部終わっても、包むものが終わりとは限らない。続きは後から生まれるので、本人に聞く
function askWhole(id) {
  const p = B.find(S, id); if (!p || B.status(S, p) !== 'check') return false;
  ask(`「${p.title}」の中は全部終わりました。これで終わり？`, [
    act_('終わり', () => finish(id)),
    act_('まだある', () => { visit(s => { s.at = id; s.focus = null; }); tell('何が残っていそうですか？'); $('words').focus(); })]);
  return true;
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
  preview = null; tell(`「${words.replace(/\s+/g, ' ')}」をつないでいます`, false, words); render();
  try {
    if (!sample) { drop(words); return; }
    const ask = async more => { const a = await limit(sample.json(buildPrompt(S, words, recent) + more, { cache: false }), 90000); if (!a || typeof a !== 'object') throw 0; return a; };
    let answer = await ask(''), r = B.applyOps(S, answer);
    // 行き先を見失ったら一度だけやり直す。それでもだめなら、つながったふりをしない
    if (r.lost.length) try { const again = await ask(`\n\n前の答えは ${JSON.stringify(r.lost)} の in / from / to が見つからないか、輪になるため置けなかった。地図にある id か、この答えの add で付けた id だけを使い、全体を答え直す。`), q = B.applyOps(S, again); if (q.lost.length < r.lost.length) [answer, r] = [again, q]; } catch {}
    const name = r.lost.find(Boolean), reply = r.lost.length ? `${name ? `「${name}」は、` : ''}うまくつなげませんでした。どこに入りますか？` : String(answer.reply ?? '').slice(0, 400) || '置きました。';
    recent.push({ 本人: words, あなた: reply, ops: r.propose ? '提案のみ' : r.ops }); recent = recent.slice(-8);
    if (r.propose && r.changed.length + S.nodes.length > 0) {
      preview = { state: r.state, words }; fresh = new Set(r.changed);
      tell(reply, false, words); render();
    } else {
      undo.push(JSON.stringify(S));
      const old = S, kept = !B.find(S, S.at) && S.at !== null ? null : level().filter(n => !B.isClosed(S, n));
      S = r.state; const now = B.find(S, S.focus);
      // 地図が変わらない一言（愚痴や疲れた）は、後で読み返さない
      if (now && r.changed.length) now.said = words.replace(/\s+/g, ' ').slice(-120);
      fresh = new Set(r.changed);
      // 話しただけで、見ていた景色を消さない。中に増えたときは包みの方を示し、入るかは本人が決める
      const stay = now && kept?.length > 1 && B.around(S, now.id).find(n => n.in === old.at);
      if (stay) { S.at = old.at; S.focus = stay.id; if (r.changed.length) stay.said = now.said; fresh.add(stay.id); }
      save();
      tell(reply, r.changed.length > 0, words, stay ? [act_('中を見る', () => enter(stay.id))] : []); render(); home();
      for (const id of r.changed) { const n = B.find(S, id); if (n.in && B.status(old, B.find(old, n.in) ?? n) !== 'check' && askWhole(n.in)) break; }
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
  tell('そのまま置きました。ほかの考えに重ねるか、話すとつながります。', true); render();
}
// 迷ったときの答えは、文章ではなく、いまここに印のついた全体の図
function whereWasI() {
  const here = B.find(S, S.focus) ?? B.find(S, S.at);
  if (!here) return tell('まだ話の途中のものはありません。思いついたことからどうぞ。');
  picked = null; whole = true; opened.clear();
  const last = here.said.length > 45 ? '…' + here.said.slice(-45) : here.said;
  tell(last ? `最後に「${last}」と言っていました。` : `今は「${here.title}」の話です。`); render();
  if (here.said) $('say').querySelector('span').classList.add('all');
}
// 考えに移る。中身があれば、その中の「今」に降りる
function goTo(id) {
  if (preview || !B.find(S, id)) return;
  const from = S.focus;
  visit(s => { s.later = s.later.filter(x => x !== id); if (from && from !== id && !B.isClosed(s, B.find(s, from)) && !s.later.includes(from)) s.later.push(from); s.focus = id; dive(s, id); });
  const n = B.find(S, S.focus) ?? B.find(S, id);
  tell(n.said && B.idleDays(n) ? `前は「${n.said}」と言っていました。` : `「${n.title}」の話です。`);
}
function dive(s, id) {
  const kids = B.inside(s, id); if (!kids.length) return;
  s.at = id; s.focus = null;
  s.focus = B.first(s, id)?.id ?? null;
}
const enter = id => visit(s => { if (B.inside(s, id).length) dive(s, id); else { s.at = id; s.focus = null; } });
// 外に出る。出てきた考えの場所に立つ
const leave = to => visit(s => { let n = B.find(s, s.at); while (n && n.in !== to) n = B.find(s, n.in); s.at = to; s.focus = n?.id ?? null; });
// 話は動かさずに、その考えのある階を見せる
function reveal(id) { const n = B.find(S, id); if (n && n.in !== S.at) visit(s => { s.focus = id; }); else if (n) { fresh = new Set([id]); render(); show(id); } }

/* ---------- 描く ---------- */
const view = () => preview?.state ?? S;
// 終わって1週間たったものはしまう。全体を見れば残っている
const tucked = n => n.done && B.idleDays(n) >= 7;
const level = () => B.inside(S, S.at).filter(n => n.x !== null && !tucked(n));
const which = (s, n) => s.links.filter(l => l.to === n.id && l.when && !B.isClosed(s, B.find(s, l.from))).map(l => `「${l.when}」なら`)[0];
// 状態と日付を並べる。日付はどの状態でも同じ所に出す
function sub(s, n, st) { return [B.isClosed(s, n) ? '' : B.when(n), state_(s, n, st)].filter(Boolean).join('・'); }
function state_(s, n, st) {
  if (st === 'done') return n.result ? `「${n.result}」になった` : '終わった';
  if (st === 'off') return '通らなかった道';
  if (st === 'habit') return n.did === B.today() ? '今日はやった' : '続けること';
  if (st === 'wish') return 'いつか';
  if (st === 'check') return '中身は終わった';
  if (st === 'wait') { const d = B.waitDays(n); return (n.who ? n.who + '待ち' : '待ち') + (d ? ` ${d}日` : ''); }
  // 枝をまたいで待っているときは、線ではなく言葉で出す
  if (st === 'rest' && B.either(s, n)) return 'どちらかのあと';
  if (st === 'rest' && which(s, n)) return which(s, n);
  if (st === 'rest') { const b = B.blockers(s, n).find(m => m.in !== n.in || !B.inside(s, s.at).includes(m)); if (b) return `「${b.title}」待ち`; }
  const kids = B.inside(s, n.id).filter(k => !B.isClosed(s, k)).length;
  if (kids && st !== 'rest') {
    const deep = B.below(s, n.id).filter(k => !B.inside(s, k.id).length), wait = deep.find(k => B.status(s, k) === 'wait');
    if (deep.some(k => B.status(s, k) === 'ready')) return '中に今できること';
    if (wait) return '中で' + state_(s, wait, 'wait');
  }
  return kids ? `中に${kids}つ` : st === 'ready' ? '今できる' : '';
}
function render() {
  const held = document.activeElement?.dataset?.id, front = B.foreground(S), showAll = whole || !!preview;
  $('pieces').replaceChildren(...level().map(n => {
    const st = B.status(S, n);
    const b = el('button', { className: 'item ' + st }, el('span', {}, el('b', { textContent: n.title }), el('i', { textContent: [S.focus === n.id && 'いまここ', n === front.next && st === 'rest' && !state_(S, n, st) ? 'その次' : '', sub(S, n, st)].filter(Boolean).join('・') })));
    b.dataset.id = n.id;
    for (const [c, on] of [['here', S.focus === n.id], ['next', n === front.next], ['near', front.near.includes(n)], ['new', fresh.has(n.id)], ['target', picked === n.id],
      ['many', B.inside(S, n.id).length], ['long', n.title.length > 9], ['haze', S.focus !== n.id && !front.near.includes(n) && (B.find(S, S.focus) || front.near.length)], ['clear', fresh.has(n.id)]]) b.classList.toggle(c, !!on);
    b.style.transform = `translate(${n.x}px,${n.y}px)`;
    return b;
  }));
  lines();
  const box = S.nodes.filter(n => B.inInbox(S, n) && !tucked(n)).sort((a, b) => (a.kind === 'wish') - (b.kind === 'wish'));
  $('box').hidden = !box.length; $('box').textContent = `つなぐ前 ${box.length}`; $('box').classList.toggle('new', box.some(n => fresh.has(n.id)));
  if (!box.length) trayOpen = false;
  $('tray').hidden = !trayOpen || showAll || !!picked; $('box').setAttribute('aria-expanded', trayOpen);
  $('form').hidden = joining; $('box').classList.toggle('off', !!picked);
  $('words').placeholder = picked ? 'これについて話す' : '思いついたまま';
  $('chips').replaceChildren(...box.map(n => {
    const b = el('button', { textContent: (n.done ? '済 ' : n.kind === 'wish' ? 'いつか：' : n.kind === 'habit' ? '続ける：' : '') + n.title, className: (n.kind === 'wish' ? 'wish ' : '') + (fresh.has(n.id) ? 'new' : '') });
    b.dataset.id = n.id; return b;
  }));
  const p = B.find(S, S.at);
  $('blank').hidden = showAll || !!level().length;
  $('blank').textContent = p ? `「${p.title}」の中には\n何がありそうですか？` : box.length ? '重ねたり、話したりすると\nつながっていきます' : '今いちばん\n気になっていることは？';
  // 包んでいるもの。押すと外に出る。いちばん内側は、それ自体を開く
  const path = p ? [...B.around(S, p.id), p] : [];
  $('crumbs').replaceChildren(...(path.length ? [el('button', { textContent: 'ぜんぶ', onclick: () => !preview && leave(null) })] : []), ...path.map((n, i) => {
    const b = el('button', { textContent: n.title, onclick: () => { if (preview) return; if (i < path.length - 1) leave(n.id); else { picked = picked === n.id ? null : n.id; joining = false; render(); } } });
    if (i === path.length - 1) b.setAttribute('aria-current', 'true');
    return b;
  }));
  $('crumbs').scrollLeft = 1e5;
  $('whole').hidden = !showAll; if (showAll) renderWhole();
  $('lost').textContent = whole ? '戻る' : '何の話だっけ？';
  $('tidy').textContent = whole ? '頭の中に戻る' : '全体を見る';
  $('undo').disabled = !undo.length || !!preview;
  renderSheet(); renderSay();
  if (held) document.querySelector(`[data-id="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
}
// 全体の形。入れ子は囲い、順番は下から上、同時にできるものは横、繰り返しは回ごとの段。
// 文字は縮めない。1画面に収まらないときは、今に関係のないまとまりをたたむ
const opened = new Set();
function renderWhole() {
  drawWhole(false);
  if ($('fig').offsetHeight > $('whole').clientHeight - 84) drawWhole(true);
  ($('fig').querySelector('.new') ?? $('fig').querySelector('.here'))?.scrollIntoView({ block: 'center' });
}
function drawWhole(tight) {
  const s = view(), box = $('whole'), stacks = [];
  const changed = n => { const o = B.find(S, n.id); return !!preview && !!B.find(s, n.id) && (!o || B.facts(o) !== B.facts(n) || links(S, n) !== links(s, n)); };
  const here = n => !preview && S.focus === n.id;
  const go = n => { if (preview) return; whole = false; if (B.inInbox(S, n)) { trayOpen = true; picked = n.id; render(); } else goTo(n.id); };
  // 今いる所・今できること・待ち・変わる所が中にあれば、たたまない
  const live = n => B.inside(s, n.id).some(k => here(k) || changed(k) || (!preview && ['ready', 'wait', 'check'].includes(B.status(s, k))) || live(k));
  const word = n => {
    if (B.inInbox(s, n)) return [B.when(n), !B.ends(n) && state_(s, n, n.kind)].filter(Boolean).join('・');
    const st = B.status(s, n), far = st === 'rest' && s.links.find(l => l.to === n.id && B.find(s, l.from).in !== n.in && !B.isClosed(s, B.find(s, l.from)));
    return [here(n) && 'いまここ', n.top && !B.isClosed(s, n) && 'いちばん大事', !B.isClosed(s, n) && B.when(n), st === 'ready' ? '今できる' : far ? `「${B.find(s, far.from).title}」待ち` : ['wait', 'check', 'wish', 'habit', 'off'].includes(st) || (st === 'done' && n.result) ? state_(s, n, st) : st === 'rest' ? (B.either(s, n) ? 'どちらかのあと' : which(s, n)) : ''].filter(Boolean).join('・');
  };
  const mark = (e, n) => { e.dataset.n = n.id; e.classList.toggle('new', changed(n)); e.classList.toggle('here', here(n)); return e; };
  const leaf = (n, cls = '', say = word(n), act = () => go(n)) => mark(el('button', { className: `leaf ${B.inInbox(s, n) && !n.done ? 'loose1' : B.status(s, n)} ${cls}`, onclick: act }, el('b', { textContent: n.title }), ...(say ? [el('i', { textContent: say })] : [])), n);
  const part = n => {
    const kids = B.inside(s, n.id);
    if (!kids.length || B.isClosed(s, n)) return leaf(n, kids.length ? 'fold' : '');
    if (tight && !live(n) && !opened.has(n.id)) return leaf(n, 'fold', `中に${kids.filter(k => !B.isClosed(s, k)).length}つ`, () => { opened.add(n.id); drawWhole(true); });
    const w = word(n);
    return mark(el('div', { className: `part ${B.status(s, n)}` }, el('button', { className: 'name', onclick: () => go(n) }, el('b', { textContent: n.title }), ...(w ? [el('i', { textContent: w })] : [])), stack(B.shape(s, n.id))), n);
  };
  const stack = rows => {
    const past = rows.filter(r => r.round && r.items.every(n => B.isClosed(s, n))), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('aria-hidden', 'true');
    const e = el('div', { className: 'stack' }, ...rows.map(r => {
      if (tight && past.includes(r)) return r === past.at(-1) ? el('small', { textContent: `${past.length > 1 ? '1〜' : ''}${r.round}回目 終わった` }) : null;
      const l = el('div', { className: 'layer' + (r.round ? ' round' : '') }, ...(r.round ? [el('small', { textContent: `${r.round}回目` })] : []), ...r.items.map(part));
      if (r.round) l.style.gridTemplateColumns = `auto repeat(${r.of}, 1fr)`;
      return l;
    }).filter(Boolean), svg);
    stacks.push([e, svg]); return e;
  };
  const loose = s.nodes.filter(n => B.inInbox(s, n) && !tucked(n)), gone = preview ? S.nodes.filter(n => !B.find(s, n.id)) : [];
  const fig = el('div', { id: 'fig' }, stack(B.shape(s)), ...(gone.length ? [el('div', { className: 'loose' }, '外す', ...gone.map(n => leaf(n, 'gone', '')))] : []),
    ...(loose.length ? [el('div', { className: 'loose' }, 'つなぐ前', ...loose.map(n => leaf(n)))] : []));
  box.replaceChildren(fig);
  // 横に並びきらず縦になった所は、順番があるように見えるので言葉で断る
  const root = (id, ids) => { let n = B.find(s, id); while (n && !ids.includes(n.id)) n = B.find(s, n.in); return n?.id; };
  const free = l => { const ids = [...l.children].map(c => c.dataset.n); return !s.links.some(k => { const a = root(k.from, ids), b = root(k.to, ids); return a && b && a !== b; }); };
  for (const l of fig.querySelectorAll('.layer:not(.round)')) if (l.children.length > 1 && free(l) && (l.lastElementChild?.offsetTop + l.lastElementChild?.offsetHeight <= l.firstElementChild?.offsetTop || l.lastElementChild?.offsetTop >= l.firstElementChild?.offsetTop + l.firstElementChild?.offsetHeight)) l.prepend(el('small', { className: 'any' }, el('span', { textContent: 'どれが先でもいい' })));
  for (const [e, svg] of stacks) {
    const o = e.getBoundingClientRect(), at = id => { const c = [...e.querySelectorAll('[data-n]')].find(x => x.dataset.n === id && x.closest('.stack') === e); if (!c) return null; const r = c.getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top }; };
    svg.innerHTML = s.links.map(l => {
      const a = at(l.from), b = at(l.to); if (!a || !b) return '';
      const cls = l.sure ? '' : 'guess';
      if (a.t < b.b && b.t < a.b) { const y = (Math.max(a.t, b.t) + Math.min(a.b, b.b)) / 2, k = b.l > a.r; return `<path class="${cls}" d="M${k ? a.r : a.l} ${y}H${k ? b.l - 7 : b.r + 7}"/><path class="tip" d="M${k ? b.l : b.r} ${y}l${k ? -9 : 9} -5v10z"/>`; }
      const x1 = (a.l + a.r) / 2, x2 = (b.l + b.r) / 2, k = Math.max(8, (a.t - b.b) / 2);
      return `<path class="${cls}" d="M${x1} ${a.t}C${x1} ${a.t - k} ${x2} ${b.b + k} ${x2} ${b.b + 7}"/><path class="tip" d="M${x2} ${b.b}l5 9h-10z"/>`;
    }).join('');
  }
}
const links = (s, n) => s.links.filter(l => l.to === n.id).map(l => l.from + (l.when ?? '')).sort().join();
function lines() {
  const out = [], on = new Map(level().map(n => [n.id, n]));
  for (const l of S.links) {
    const a = on.get(l.from), b = on.get(l.to);
    // 線は今の考えの周りにだけ見える
    if (!a || !b || (a.id !== S.focus && b.id !== S.focus && S.focus && !(fresh.has(a.id) && fresh.has(b.id)))) continue;
    const x1 = a.x + B.W / 2, y1 = a.y + 2, x2 = b.x + B.W / 2, y2 = b.y + B.H + 9, k = y1 > y2 ? Math.max(5, (y1 - y2) / 2) : 30;
    out.push(`<path class="${l.sure ? '' : 'guess'}" d="M${x1} ${y1}C${x1} ${y1 - k} ${x2} ${y2 + k} ${x2} ${y2}"/><path class="tip" d="M${x2} ${y2 - 9}l7 12h-14z"/>`);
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
  if (line.acts?.length || line.draft) { const x = el('button', { className: 'x', textContent: '×', onclick: hush }); x.setAttribute('aria-label', '閉じる'); (box.querySelector('.acts') ?? box).append(x); }
  else fade = setTimeout(hush, line.canUndo ? 9000 : 6000); // 答えを求めない一言は、自分から消える
}
let shown = null, more = false;
function renderSheet() {
  const n = !preview && B.find(S, picked), box = $('sheet');
  box.hidden = !n; if (!n) { shown = null; joining = false; return; }
  const kids = B.inside(S, n.id).length, key = JSON.stringify([n, S.links, joining, S.focus, S.at, kids]); if (shown === key) return; shown = key;
  const me = () => B.find(S, n.id), link = l => S.links.find(x => x.from === l.from && x.to === l.to);
  const title = el('input', { id: 'title', value: n.title, onchange: e => { const v = e.target.value.trim(); if (v) change(() => { me().title = v.slice(0, 80); }); } });
  title.setAttribute('aria-label', '名前');
  const act = (textContent, onclick) => el('button', { textContent, onclick });
  const near = S.links.filter(l => l.from === n.id || l.to === n.id).map(l => {
    const other = B.find(S, l.from === n.id ? l.to : l.from);
    return el('li', {}, el('span', { textContent: (l.from === n.id ? `${l.when ? `「${l.when}」なら` : 'このあと'}「${other.title}」` : `「${other.title}」${l.when ? `が「${l.when}」なら` : 'のあと'}`) + (l.sure ? '' : '（AIの推測）') }),
      ...(l.sure ? [] : [act('合っている', () => change(() => { link(l).sure = true; }))]),
      act('切る', () => change(s => { s.links = s.links.filter(x => x !== link(l)); })));
  });
  const date = (name, value, set) => el('label', {}, name, el('input', { type: 'date', value, onchange: e => { const v = e.target.value; change(() => set(v)); } }));
  const kind = el('select', { id: 'kind', onchange: e => { const v = e.target.value; change(s => { B.setKind(s, n.id, v); }); } }, ...Object.entries(KIND).map(([value, textContent]) => el('option', { value, textContent, selected: value === n.kind })));
  kind.setAttribute('aria-label', '種類');
  if (joining) return box.replaceChildren(el('div', { className: 'row' }, `「${n.title}」とつなげるものを選んでください`, act('やめる', () => { joining = false; render(); })));
  box.replaceChildren(el('div', { className: 'row' }, title, act('閉じる', () => { picked = null; render(); })),
    el('div', { className: 'row' },
      act(n.kind === 'habit' ? (n.did === B.today() ? '今日はまだ' : '今日やった') : n.done ? '終わっていない' : '終わった', () => { if (n.done) change(s => { Object.assign(me(), { done: false, result: '', touched: Date.now() }); B.reopen(s, n.id); }); else { picked = null; finish(n.id); } }),
      ...(S.at === n.id ? [] : [act('つなげる', () => { joining = true; render(); }), ...(kids ? [] : [act('中を分ける', () => enter(n.id))])])),
    el('details', { open: more, ontoggle: e => { more = e.target.open; } }, el('summary', { textContent: 'つながりと種類' }),
      el('div', { className: 'row' }, kind, ...(n.in ? [act('ひとつ外に出す', () => { picked = null; putIn(n.id, B.find(S, n.in).in); })] : []),
        act('消す', () => { const t = n.title, k = B.below(S, n.id).length; picked = null; change(s => B.removeNode(s, n.id, true)); tell(`「${t}」${k ? `と中の${k}つ` : ''}を消しました。`, true); })),
      ...(B.ends(n) ? [el('div', { className: 'row' }, date('締切', n.by, v => { me().by = v; }), ...(n.maybe.length || n.on.length > 1 ? [el('span', { textContent: B.when({ ...n, by: '' }) })] : []), date(n.maybe.length ? '決まった日' : 'やる日', n.on.length === 1 ? n.on[0] : '', v => { Object.assign(me(), { on: v ? [v] : [], ...(v ? { maybe: [] } : {}) }); }),
        act(n.top ? 'いちばん大事を外す' : 'いちばん大事', () => change(() => { me().top = !n.top; })))] : []),
      el('ul', {}, ...near)));
}

/* ---------- 視点 ---------- */
function look() { $('world').style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.z})`; }
// 今ここの周りを見せる。何も選んでいなければ、その階の真ん中
function home() {
  const on = level(), r = $('board').getBoundingClientRect(), n = B.find(S, S.focus);
  cam.z = r.width < 600 ? .8 : 1;
  if (n && n.x !== null) {
    // すぐ手が届くものも一緒に入るなら、間をとって見せる
    const xs = [n, ...B.foreground(S).near].map(m => m.x), a = Math.min(...xs), b = Math.max(...xs);
    return center({ x: (b - a + B.W) * cam.z <= r.width - 24 ? (a + b) / 2 : n.x, y: n.y });
  }
  if (!on.length) return look();
  const mid = k => (Math.min(...on.map(n => n[k])) + Math.max(...on.map(n => n[k]))) / 2;
  center({ x: mid('x'), y: mid('y') }, .45);
}
function center(n, h = .62) {
  const r = $('board').getBoundingClientRect();
  $('world').classList.add('glide'); setTimeout(() => $('world').classList.remove('glide'), 500);
  cam.x = r.width / 2 - (n.x + B.W / 2) * cam.z; cam.y = r.height * h - (n.y + B.H / 2) * cam.z; look();
}
// 見えているなら動かさない
function show(id) {
  const n = level().find(m => m.id === id); if (!n) return;
  const r = $('board').getBoundingClientRect(), x = n.x * cam.z + cam.x, y = n.y * cam.z + cam.y;
  if (x < 0 || y < 0 || x + B.W * cam.z > r.width || y + B.H * cam.z > r.height - 60) center(n);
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
  if (joining && picked && picked !== id) { const from = picked; joining = false; picked = null; return meet(from, id); }
  if (id !== S.at && B.inside(S, id).length && !joining) return enter(id);
  picked = picked === id ? null : id; joining = false; render(); if (picked) show(id);
}
function down(e) {
  if (e.button || e.target.closest('#whole,#say,#plant')) return;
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
  act.x = act.n.x + dx / cam.z; act.y = act.n.y + dy / cam.z;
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
  if (!a.moved && !a.n && !preview && !joining && twice(e)) return plant(e.clientX, e.clientY);
  if (!a.moved) { if (a.n) tap(a.n.id); else if (picked) { picked = null; render(); } else hush(); return; }
  if (!a.n) return;
  // 重ねたらつながる。それ以外は置いた場所に残る
  if (a.over) { return meet(a.n.id, a.over.dataset.id); }
  change(s => { Object.assign(B.find(s, a.n.id), { x: a.x, y: a.y }); });
}
// 空いている所を2回続けて押すと、そこに考えが生える。名前を書かずに離れたら、何も残らない
let lastTap = null;
function twice(e) {
  const p = lastTap, t = performance.now(), hit = p && t - p.t < 400 && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 32;
  lastTap = hit ? null : { t, x: e.clientX, y: e.clientY };
  return hit;
}
function plant(cx, cy) {
  planting?.end(true);
  const r = $('board').getBoundingClientRect(), x = (cx - r.left - cam.x) / cam.z - B.W / 2, y = (cy - r.top - cam.y) / cam.z - B.H / 2, level = S.at, back = { ...cam };
  const name = el('input', { type: 'text', maxLength: 80, enterKeyHint: 'done', autocomplete: 'off' }), box = el('form', { id: 'plant' }, name);
  name.setAttribute('aria-label', 'ここに置く考えの名前'); box.style.transform = `translate(${x}px,${y}px)`;
  const end = keep => {
    if (planting !== me) return; planting = null;
    const title = name.value.trim(); box.remove(); $('board').scrollTo(0, 0); cam = back; look();
    if (!keep || !title) return;
    const q = B.applyOps(S, { ops: [{ op: 'add', title, in: B.find(S, level) ? level : null }] }), id = q.changed[0];
    change(s => { Object.assign(s, { nodes: q.state.nodes }); Object.assign(B.find(s, id), { x, y }); });
    fresh = new Set([id]); render(); tell(`「${B.find(S, id).title}」を置きました。`, true);
  };
  const me = planting = { end, box };
  box.addEventListener('submit', e => { e.preventDefault(); end(true); });
  name.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); end(false); } });
  name.addEventListener('blur', () => end(true));
  picked = null; hush(); render(); $('world').append(box); name.focus({ preventScroll: true }); seeBox();
}
// キーボードが出て画面が縮んでも、書いている箱を隠さない
function seeBox() {
  if (!planting) return;
  $('board').scrollTo(0, 0);
  const r = $('board').getBoundingClientRect(), b = planting.box.getBoundingClientRect(), low = Math.min(r.bottom, visualViewport?.height ?? innerHeight) - 12;
  cam.y += b.bottom > low ? low - b.bottom : b.top < r.top + 8 ? r.top + 8 - b.top : 0;
  cam.x += b.right > r.right - 8 ? r.right - 8 - b.right : b.left < r.left + 8 ? r.left + 8 - b.left : 0;
  look();
}
visualViewport?.addEventListener('resize', seeBox);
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
  if (p.over && e.type === 'pointerup') meet(p.id, p.over.dataset.id); else p.over?.classList.remove('target');
  const r = $('board').getBoundingClientRect();
  if (!whole && !p.over && e.type === 'pointerup' && e.clientY > r.top && e.clientY < r.bottom) change(s => { B.moveInto(s, p.id, s.at); Object.assign(B.find(s, p.id), { x: (e.clientX - r.left - cam.x) / cam.z - B.W / 2, y: (e.clientY - r.top - cam.y) / cam.z - B.H }); });
};
addEventListener('pointerup', release); addEventListener('pointercancel', release);
$('chips').addEventListener('click', e => { const c = e.target.closest('[data-id]'); if (c && !justPulled) tap(c.dataset.id); });

/* ---------- 入力 ---------- */
const words = $('words');
$('box').onclick = () => { trayOpen = !trayOpen; render(); };
$('menu').addEventListener('click', e => { if (e.target.closest('button')) $('menu').open = false; });
addEventListener('pointerdown', e => { if (!e.target.closest('#menu')) $('menu').open = false; });
const grow = () => { words.style.height = 'auto'; words.style.height = Math.min(140, words.scrollHeight + 3) + 'px'; };
const submit = () => { const t = words.value; words.value = ''; if (t.trim() && picked && B.find(S, picked)) { if (picked !== S.at) S.focus = picked; picked = null; } grow(); speak(t); };
words.addEventListener('input', grow);
words.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && matchMedia('(hover:hover)').matches) { e.preventDefault(); submit(); } });
$('form').addEventListener('submit', e => { e.preventDefault(); submit(); });
$('undo').onclick = stepBack; $('tidy').onclick = () => { if (preview) return; whole = !whole; opened.clear(); picked = null; render(); }; $('lost').onclick = () => { if (preview) return; if (!whole) return whereWasI(); whole = false; hush(); render(); home(); }; $('take').onclick = take; $('copy').onclick = () => copy(B.outline(S));
$('fresh').onclick = wipe;
function wipe() { change(s => Object.assign(s, B.empty(), { seen: Date.now() })); picked = null; recent = []; tell('まっさらにしました。頭にあることを、順番を気にせずどうぞ。'); render(); home(); words.focus(); }
function accept() { undo.push(JSON.stringify(S)); S = preview.state; preview = null; setTimeout(home); recent.push({ 本人: '（組み直し案を採用した）' }); save(); tell('この形にしました。', true); render(); show(S.focus); if (queue.length) pump(); }
function refuse() { preview = null; setTimeout(home); fresh = new Set(); recent.push({ 本人: '（組み直し案を採用しなかった）' }); tell('今のままにしました。'); render(); if (queue.length) pump(); }
addEventListener('keydown', e => { if (e.key === 'Escape') { $('menu').open = false; if (picked) { picked = null; render(); } else hush(); } if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !/INPUT|TEXTAREA/.test(e.target.tagName) && !preview) { e.preventDefault(); stepBack(); } });
let width = 0; const ro = new ResizeObserver(() => { const w = $('board').clientWidth; if (planting) { width = w; return seeBox(); } if (w !== width) { width = w; home(); if (!$('whole').hidden) renderWhole(); } else if (!preview && !dragging) show(picked ?? S.focus); }); ro.observe($('board'));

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
