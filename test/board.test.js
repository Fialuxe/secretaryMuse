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
