import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../prototype/board.js';
const { empty, clean, applyOps, status, trail, inInbox, example, find, addLink, moveInto, removeNode, choices, stalled, stale, outline, foreground, tree, around, W, H } = B;

const by = (s, t) => s.nodes.find(n => n.title === t);
const names = a => a.map(n => n.title);

test('論文を書いた次は卒業ではなく、中で続きが増えていく', () => {
  let s = applyOps(empty(), { focus: 'w', ops: [
    { op: 'add', id: 'g', title: '卒業研究' }, { op: 'add', id: 'p', title: '卒業論文', in: 'g' }, { op: 'add', id: 'w', title: '書く', in: 'p' }] }).state;
  assert.equal(foreground(s).next, null);
  s = applyOps(s, { ops: [{ op: 'add', id: 'c', title: 'チェック', in: by(s, '卒業論文').id, kind: 'wait' }, { op: 'link', from: by(s, '書く').id, to: 'c' },
    { op: 'add', id: 'f', title: '第1回修正', in: by(s, '卒業論文').id }, { op: 'link', from: 'c', to: 'f' }] }).state;
  assert.equal(foreground(s).next.title, 'チェック');
  assert.deepEqual(tree(s).map(r => [r.node.title, r.depth]), [['卒業研究', 0], ['卒業論文', 1], ['書く', 2], ['チェック', 2], ['第1回修正', 2]]);
  for (const t of ['書く', 'チェック', '第1回修正']) by(s, t).done = true;
  assert.equal(status(s, by(s, '卒業論文')), 'check');
  assert.equal(by(s, '卒業論文').done, false);
  by(s, '卒業論文').done = true;
  assert.equal(status(s, by(s, '卒業研究')), 'check');
  s = applyOps(s, { ops: [{ op: 'add', id: 'f2', title: '第2回修正', in: by(s, '卒業論文').id }] }).state;
  assert.equal(status(s, by(s, '卒業論文')), 'open');
});

test('送る→返事→着手が、できる/待ち/休みに分かれ、終わると進む', () => {
  let s = applyOps(empty(), { focus: 'c', ops: [{ op: 'link', from: 'a', to: 'b', sure: true }, { op: 'link', from: 'b', to: 'c', sure: true },
    { op: 'add', id: 'a', title: '送る' }, { op: 'add', id: 'b', title: '返事', kind: 'wait', via: 'a' }, { op: 'add', id: 'c', title: '着手', via: 'b' }] }).state;
  const st = () => ['送る', '返事', '着手'].map(t => status(s, by(s, t)));
  assert.deepEqual(st(), ['ready', 'rest', 'rest']);
  by(s, '送る').done = true; assert.deepEqual(st(), ['done', 'wait', 'rest']);
  by(s, '返事').done = true; assert.deepEqual(st(), ['done', 'done', 'ready']);
  assert.deepEqual(names(trail(s)), ['送る', '返事', '着手']);
});

test('包むものが待っていれば中も待つ。包むものが終われば中も終わり', () => {
  const s = example();
  assert.equal(status(s, find(s, 'write')), 'rest');
  assert.deepEqual(B.blockers(s, find(s, 'write')).map(n => n.id), ['collect']);
  find(s, 'ethics').done = true;
  assert.equal(status(s, find(s, 'reward')), 'done');
});

test('包むものへの矢印、入れ子の輪、枝をまたぐ堂々巡りは拒む', () => {
  const s = example(), before = JSON.stringify(s);
  assert.equal(addLink(s, 'write', 'paper'), false);
  assert.equal(addLink(s, 'goal', 'write'), false);
  assert.equal(addLink(s, 'write', 'reward'), false);
  assert.equal(moveInto(s, 'goal', 'write'), false);
  assert.equal(moveInto(s, 'paper', 'consent'), false);
  assert.equal(JSON.stringify(s), before);
});

test('元は変わらず、置いてあるものは動かず、同じ階で重ならない', () => {
  const s = example(), before = JSON.stringify(s);
  const r = applyOps(s, { ops: Array.from({ length: 9 }, (_, i) => ({ op: 'add', title: 't' + i, in: 'consent' })) }).state;
  assert.equal(JSON.stringify(s), before);
  for (const n of s.nodes) assert.deepEqual([find(r, n.id).x, find(r, n.id).y], [n.x, n.y]);
  for (const a of r.nodes) for (const b of r.nodes) if (a !== b && a.in === b.in && a.x !== null && b.x !== null)
    assert.ok(Math.abs(a.x - b.x) >= W || Math.abs(a.y - b.y) >= H, a.title + b.title);
  assert.equal(inInbox(r, find(r, 'book')), true);
});

test('前の形の保存データを、なくさずに移す', () => {
  const n = (id, o = {}) => ({ id, title: id, kind: 'task', x: 1, y: 1, ...o });
  const old = { nodes: [n('g', { kind: 'goal' }), n('w', { parent: 'g', x: 5, y: 120 }), n('c', { x: 5, y: 240 }), n('memo', { x: null, y: null }), n('solo', { x: 900 }), n('solo2', { x: 900, y: 200 })],
    links: [['w', 'g'], ['c', 'w'], ['c', 'g'], ['solo2', 'solo']].map(([from, to]) => ({ from, to, sure: true })), focus: 'w', later: ['c'] };
  const s = clean(old);
  assert.equal(s.nodes.length, 6);
  assert.deepEqual([find(s, 'w').in, find(s, 'c').in, find(s, 'solo').in], ['g', 'g', null]);
  assert.deepEqual(s.links.map(l => l.from + l.to), ['cw', 'solo2solo']);
  assert.deepEqual([find(s, 'w').x, find(s, 'w').y, s.at, s.focus], [5, 120, 'g', 'w']);
  assert.equal(inInbox(s, find(s, 'memo')), true);
  assert.deepEqual(clean(structuredClone(s)), s);
});

test('大きな組み替えは提案になる。消しても順番と中身は残る', () => {
  const s = example();
  assert.equal(applyOps(s, { ops: [{ op: 'remove', id: 'prof' }] }).propose, false);
  assert.equal(applyOps(s, { ops: [{ op: 'remove', id: 'prof' }, { op: 'remove', id: 'ethics' }] }).propose, true);
  removeNode(s, 'review');
  assert.ok(s.links.some(l => l.from === 'write' && l.to === 'fix'));
  removeNode(s, 'consent'); assert.equal(find(s, 'body').in, 'ethics');
  removeNode(s, 'ethics', true); assert.equal(find(s, 'body'), undefined);
  assert.equal(s.focus, null);
});

test('疲れている日は軽いもの1つだけ。いつかと待ちは勧めない', () => {
  const s = example();
  assert.ok(choices(s, 'low').length === 1 && choices(s, 'low')[0].node.light);
  assert.ok(choices(s, 'high').length <= 3 && choices(s, 'high').every(c => status(s, c.node) === 'ready'));
  assert.equal(status(s, find(s, 'trip')), 'wish');
});

test('滞りは待ちだけ、棚卸しは5つまで。書き出しに全部載る', () => {
  const s = example();
  assert.deepEqual(stalled(s).map(n => n.id), ['reply']);
  for (const n of s.nodes) n.touched = 0;
  assert.ok(stale(s).length <= 5 && stale(s).every(n => n.kind !== 'wish'));
  for (const n of s.nodes) assert.ok(outline(s).includes(n.title));
});

test('壊れた入力でも落ちない', () => {
  clean(null); clean({ nodes: [null, { id: 1 }], links: [null] });
  clean({ v: 2, nodes: [{ id: 'a', title: 'a', in: 'b' }, { id: 'b', title: 'b', in: 'a' }] });
  applyOps(empty(), null); applyOps(empty(), { ops: [null, { op: 'link' }, { op: 'update', id: 'z' }, { op: 'move', id: 'z' }], focus: 'z', later: ['z'] });
  const s = example(); assert.deepEqual(around(s, 'reward').map(n => n.id), ['goal', 'ethics', 'consent']);
  assert.equal(foreground(s).next.id, 'body');
});

test('全体の形: 同時にできるものは同じ段、繰り返しは回ごとの段', () => {
  const s = example(), rows = id => B.shape(s, id).map(r => (r.round ? r.round + ':' : '') + names(r.items).join('+'));
  assert.deepEqual(rows('goal'), ['倫理審査+先生に相談', 'データを集める', '卒業論文']);
  assert.deepEqual(rows('paper'), ['書く', '1:チェックしてもらう+第1回修正', '2:チェックしてもらう+第2回修正']);
  assert.deepEqual(rows('ethics'), ['同意書を作る', '申請する', '承認が下りる']);
  assert.deepEqual(B.shape(empty()), []);
});

test('行き先を見失ったら黙って外に置かず、知らせる。題名で分かるなら補う', () => {
  const s = applyOps(empty(), { ops: [{ op: 'add', id: 'p', title: '卒業論文' }] });
  const paper = s.state.nodes[0].id;
  assert.equal(s.ops[0].id, paper); // 記録には仮の番号を残さない
  assert.deepEqual(s.lost, []);
  const bad = applyOps(s.state, { ops: [{ op: 'add', title: '書く', in: 'p' }, { op: 'link', from: 'p', to: 'zz' }] });
  assert.deepEqual(bad.lost, ['書く', '']); // 番号は人に見せない
  const ok = applyOps(s.state, { ops: [{ op: 'add', title: '書く', in: '卒業論文' }] });
  assert.deepEqual(ok.lost, []); assert.equal(ok.state.nodes[1].in, paper);
  const loop = applyOps(ok.state, { ops: [{ op: 'move', id: '卒業論文', in: '書く' }] });
  assert.deepEqual(loop.lost, ['卒業論文']);
});

test('やめたものは、中身の待ちごと外せる。中身があれば提案にする', () => {
  const r = applyOps(example(), { ops: [{ op: 'remove', id: 'ethics', deep: true }] });
  assert.equal(r.propose, true);
  assert.ok(!r.state.nodes.some(n => ['ethics', 'approve', 'consent', 'reward'].includes(n.id)));
  assert.ok(applyOps(example(), { ops: [{ op: 'remove', id: 'ethics' }] }).state.nodes.some(n => n.id === 'approve'));
});

test('「先週頼んだ」は、待ちの日数に入る', () => {
  const n = applyOps(empty(), { ops: [{ op: 'add', title: '返事', kind: 'wait', days: 7 }] }).state.nodes[0];
  assert.equal(B.idleDays(n), 7);
});

test('全体の形: 中身どうしの待ちも、包みの上下に出る。待ち合っても止まらない', () => {
  const s = clean({ v: 2, nodes: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'a1', title: '1', in: 'a' }, { id: 'a2', title: '2', in: 'a' }, { id: 'b1', title: '3', in: 'b' }, { id: 'b2', title: '4', in: 'b' }], links: [{ from: 'a1', to: 'b1' }] });
  assert.deepEqual(B.shape(s).map(r => names(r.items).join()), ['A', 'B']);
  s.links.push({ from: 'b2', to: 'a2', sure: true });
  assert.deepEqual(B.shape(s).map(r => names(r.items).join()), ['A,B']);
});

/* ---------- 終わるもの・終わらないもの・通らなかった道 ---------- */
const NOW = Date.parse('2026-12-26T03:00:00Z'), D = (id, o = {}) => ({ id, title: id, ...o }), map = (nodes, links = []) => clean({ v: 2, nodes, links: links.map(([from, to, when]) => ({ from, to, when })) });
const st = (s, id) => status(s, find(s, id), NOW);

test('終わらないものだけの包みは「中身は終わった」にならず、残りの判定も邪魔しない', () => {
  for (const kind of ['wish', 'habit']) {
    assert.equal(st(map([D('p'), D('a', { in: 'p', kind })]), 'p'), 'open');
    assert.equal(st(map([D('p'), D('a', { in: 'p', kind }), D('b', { in: 'p', done: true })]), 'p'), 'check');
    assert.equal(st(map([D('p'), D('a', { in: 'p', kind }), D('b', { in: 'p' })]), 'p'), 'open');
  }
});

test('習慣は今日やっても終わらず、明日また戻り、誰も待たせない', () => {
  let s = map([D('h', { kind: 'habit' }), D('t'), D('p', { done: true })], [['h', 't']]);
  assert.equal(st(s, 't'), 'ready');
  s = applyOps(s, { ops: [{ op: 'update', id: 'h', done: true }, { op: 'move', id: 'h', in: 'p' }] }, NOW).state;
  assert.deepEqual([find(s, 'h').done, find(s, 'h').did, B.today(NOW + 864e5) === find(s, 'h').did, find(s, 'p').done], [false, '2026-12-26', false, true]);
  assert.ok(!choices(s, 'high').some(c => c.node.id === 'h'));
  s = applyOps(map([D('x', { done: true, result: 'r' })]), { ops: [{ op: 'update', id: 'x', kind: 'habit' }] }).state; assert.equal(find(s, 'x').done, false);
});

test('分かれ目: 決まるまで両方待ち、決まれば片方だけ進み、合流は残った方だけを待つ', () => {
  const s = map([D('p'), D('j', { in: 'p' }), D('a', { in: 'p' }), D('a2', { in: 'p' }), D('b', { in: 'p' }), D('m', { in: 'p' }), D('ak', { in: 'a' })], [['j', 'a', '続ける'], ['j', 'b', '抜ける'], ['a', 'a2'], ['a2', 'm'], ['b', 'm']]);
  assert.deepEqual(['a', 'b', 'm'].map(i => st(s, i)), ['rest', 'rest', 'rest']);
  assert.equal(applyOps(s, { ops: [{ op: 'update', id: 'j', done: true }] }).wrong.length, 1);
  assert.equal(applyOps(s, { ops: [{ op: 'update', id: 'j', result: 'やめる' }] }).wrong.length, 1);
  find(s, 'j').done = true; assert.deepEqual([st(s, 'a'), st(s, 'b')], ['rest', 'rest']); // 結果が分からない間は、どちらも進めない
  const t = applyOps(s, { ops: [{ op: 'update', id: 'j', result: '抜ける' }] }).state;
  assert.deepEqual(['a', 'a2', 'ak', 'b', 'm'].map(i => st(t, i)), ['off', 'off', 'off', 'ready', 'rest']);
  find(t, 'b').done = true; assert.equal(st(t, 'm'), 'ready');
  find(t, 'm').done = true; assert.equal(st(t, 'p'), 'check'); // 通らなかった道が残っていても、全部終わったと分かる
  find(t, 'j').result = '続ける'; assert.deepEqual([st(t, 'a2'), st(t, 'b')], ['rest', 'done']); // 決め直せば戻る
  assert.deepEqual(clean(structuredClone(t)), t);
});

test('急ぎは、この先に控えた締切からも伝わる。大事と言われたものは包みごと上に来る', () => {
  const s = map([D('big', { top: true }), D('x', { in: 'big' }), D('y', { in: 'big', by: '2027-01-15' }), D('home', { by: '2027-01-04' }), D('soon', { by: '2026-12-27' }), D('none'), D('w1'), D('w2', { by: '2027-01-10' })], [['x', 'y'], ['w1', 'w2']]);
  assert.deepEqual([B.due(s, find(s, 'x'), NOW).left, B.due(s, find(s, 'w1'), NOW).node.id, B.due(s, find(s, 'none'), NOW)], [20, 'w2', null]);
  assert.deepEqual(s.nodes.filter(n => st(s, n.id) === 'ready').sort((a, b) => B.sooner(s, a, b, NOW)).map(n => n.id), ['soon', 'x', 'home', 'w1', 'none']);
  find(s, 'w2').done = true; assert.equal(B.due(s, find(s, 'w1'), NOW), null);
});

test('当日より前は休み、候補のうちは決めることが今できる。重なりは包みを数えない', () => {
  const s = map([D('ev', { on: ['2026-12-28'] }), D('cand', { maybe: ['2026-12-28', '2027-01-05..'] }), D('p', { by: '2027-01-15' }), D('c', { in: 'p', by: '2027-01-15' })]);
  assert.deepEqual([st(s, 'ev'), st(s, 'cand')], ['rest', 'ready']);
  assert.equal(status(s, find(s, 'ev'), Date.parse('2026-12-27T15:30:00Z')), 'ready'); // 日本では28日
  assert.deepEqual(B.clashes(s, NOW).map(c => [c.date, c.items.length]), [['2026-12-28', 2]]);
  for (const by of ['2027-02-30', '12/28', 5, {}]) assert.equal(applyOps(s, { ops: [{ op: 'update', id: 'p', by }] }).wrong.length, 1);
  assert.equal(find(applyOps(s, { ops: [{ op: 'update', id: 'p', by: null }] }).state, 'p').by, '');
});

test('見る場所や並びは中身ではない。話しかけのものは、言い忘れても消えない', () => {
  const s = example(), a = B.content(s); s.focus = null; s.at = null; find(s, 'ethics').x += 300;
  assert.deepEqual(B.differs(a, B.content(s)), []);
  find(s, 'ethics').title = '審査'; assert.deepEqual(B.differs(a, B.content(s)), ['審査']);
  const r = applyOps(example(), { later: ['slides'], ops: [] }).state; assert.deepEqual(r.later, ['collect', 'slides']);
  assert.deepEqual(applyOps(r, { later_done: ['collect'], ops: [] }).state.later, ['slides']);
});

test('でたらめな地図でも、どの一覧も同じ判定を使い、止まらない', () => {
  let z = 7; const R = n => (z = (z * 48271) % 2147483647) % n;
  for (let k = 0; k < 150; k++) {
    const N = 4 + R(22), kinds = ['task', 'task', 'wait', 'wish', 'habit'];
    const s = map(Array.from({ length: N }, (_, i) => D('n' + i, { in: i && R(3) ? 'n' + R(i) : null, kind: kinds[R(5)], done: !R(4), result: ['', 'A', 'B'][R(3)], by: R(4) ? '' : `2027-01-${10 + R(20)}`, on: R(5) ? [] : ['2026-12-28'], maybe: R(5) ? [] : ['2026-12-28', '2026-12-29..'].slice(R(2)) })), Array.from({ length: N }, () => ['n' + R(N), 'n' + R(N), ['', 'A', 'B'][R(3)]]));
    const all = s.nodes.map(n => status(s, n, NOW)), text = outline(s, NOW).split('\n');
    assert.equal(text.length, N);
    for (const [i, n] of s.nodes.entries()) {
      const line = text.find(l => l.includes(`] ${n.title}（`) || l.endsWith(`] ${n.title}`));
      assert.equal(line.includes('今できる'), all[i] === 'ready'); assert.equal(line.includes('通らなかった道'), all[i] === 'off');
      if (all[i] === 'off') assert.ok(!B.due(s, n, NOW));
    }
    B.clashes(s, NOW); foreground(s); choices(s, 'mid'); assert.deepEqual(clean(structuredClone(s)), s);
  }
});

/* ---------- 1つの値に2つの意味を持たせない ---------- */
test('待った日数は、名前や日付を直しても変わらない。相手の番になった時から数える', () => {
  const ago = d => NOW - d * 864e5, w = () => map([D('a', { touched: ago(9) }), D('w', { kind: 'wait', touched: ago(5) }), D('v', { kind: 'wait', touched: ago(9) })], [['a', 'v']]);
  const wd = (ops, id = 'w') => B.waitDays(find(applyOps(w(), { ops }, NOW).state, id), NOW);
  assert.equal(wd([{ op: 'update', id: 'w', title: 'x', by: '2027-01-01', who: '田中' }]), 5);
  assert.equal(wd([{ op: 'update', id: 'w', days: 2 }]), 2);
  assert.equal(wd([{ op: 'update', id: 'a', done: true }], 'v'), 0);
  assert.equal(wd([{ op: 'update', id: 'a', done: true }, { op: 'update', id: 'v', days: 3 }], 'v'), 3);
  assert.equal(wd([{ op: 'update', id: 'a', kind: 'wait' }], 'a'), 0);
});

test('候補は決まった日と別。1つでも幅でも、決める作業は今できる。決まれば候補は消える', () => {
  for (const maybe of [['2026-12-28'], ['2027-01-05..'], ['2026-12-28', '2027-01-05..2027-01-08'], ['..2027-01-08']]) {
    const r = applyOps(map([D('t')]), { ops: [{ op: 'update', id: 't', maybe }] }, NOW); assert.deepEqual(r.wrong, []);
    assert.equal(st(r.state, 't'), 'ready'); assert.deepEqual(clean(structuredClone(r.state)), r.state);
    const d = applyOps(r.state, { ops: [{ op: 'update', id: 't', on: ['2026-12-28'] }] }, NOW).state; assert.deepEqual([st(d, 't'), find(d, 't').maybe], ['rest', []]);
  }
  assert.match(outline(map([D('t', { maybe: ['2027-01-05..', '2026-12-28'] })]), NOW), /候補 12\/28か1\/5以降/);
  for (const maybe of ['1/5以降', '..', '2027-01-08..2027-01-05', '2027-01-05..x']) assert.equal(applyOps(map([D('t')]), { ops: [{ op: 'update', id: 't', maybe }] }).wrong.length, 1);
  assert.deepEqual(find(map([D('t', { on: ['2026-12-28', '2026-12-30'] })]), 't').maybe, ['2026-12-28', '2026-12-30']); // 前の形で候補だったもの
});

test('同じ日でも、予定の重なりと締切の重なりを分ける。幅のある候補は重なりにしない', () => {
  const k = (...nodes) => B.clashes(map(nodes), NOW).map(c => c.kind), d = '2026-12-28';
  assert.deepEqual(k(D('a', { on: [d] }), D('b', { maybe: [d] })), ['予定が重なる']);
  assert.deepEqual(k(D('a', { by: d }), D('b', { by: d })), ['締切が同じ日']);
  assert.deepEqual(k(D('a', { on: [d] }), D('b', { by: d })), ['予定の日に締切もある']);
  assert.deepEqual(k(D('a', { on: [d] }), D('b', { maybe: ['2026-12-28..'] })), []);
  assert.deepEqual(k(D('a', { on: [d], by: d })), []);
});

test('合流は「どちらか」と読め、片方が直接つながっていても通る。両方要るものは「どちらか」にしない', () => {
  const s = map(['j', 'a', 'a2', 'b', 'x', 'm', 'k'].map(i => D(i)), [['j', 'a', '続ける'], ['a', 'a2'], ['j', 'b', '抜ける'], ['a2', 'm'], ['b', 'm'], ['x', 'm'], ['a2', 'k'], ['j', 'k', '抜ける']]);
  const say = (t, i) => B.after(t, find(t, i)), pick = r => { const t = structuredClone(s); Object.assign(find(t, 'j'), { done: true, result: r }); return t; };
  assert.equal(say(s, 'm'), '「a2」か「b」の、どちらかのあと・「x」のあと');
  assert.equal(say(s, 'k'), '「a2」が終わるか、「j」が「抜ける」になると進める'); assert.ok(B.either(s, find(s, 'm')));
  const out = pick('抜ける'), stay = pick('続ける');
  assert.deepEqual([st(out, 'a2'), st(out, 'k'), st(out, 'm'), say(out, 'm')], ['off', 'ready', 'rest', '「b」「x」のあと']);
  assert.deepEqual([st(stay, 'b'), st(stay, 'k'), say(stay, 'k')], ['off', 'rest', '「a2」のあと']);
  find(stay, 'a').done = find(stay, 'a2').done = true; assert.equal(st(stay, 'k'), 'ready');
  assert.ok(!B.either(map([D('a'), D('b'), D('m')], [['a', 'm'], ['b', 'm']]), D('m')));
});
