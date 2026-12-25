import test from 'node:test';
import assert from 'node:assert/strict';
import { empty, clean, applyOps, status, trail, inInbox, example, find, addLink, removeNode, choices, stalled, stale, outline, foreground, tidy, W, H } from '../prototype/board.js';

const by = (s, t) => s.nodes.find(n => n.title === t);
const slack = { focus: 'c', ops: [
  { op: 'link', from: 'a', to: 'b', sure: true }, { op: 'link', from: 'b', to: 'c', sure: true },
  { op: 'add', id: 'a', title: '送る' }, { op: 'add', id: 'b', title: '返事', kind: 'wait', parent: 'a' },
  { op: 'add', id: 'c', title: '着手', parent: 'b' }] };

test('送る→返事→着手が、できる/待ち/休みに分かれ、終わると進む', () => {
  let s = applyOps(empty(), slack).state;
  const st = () => ['送る', '返事', '着手'].map(t => status(s, by(s, t)));
  assert.deepEqual(st(), ['ready', 'rest', 'rest']);
  s = applyOps(s, { ops: [{ op: 'update', id: by(s, '送る').id, done: true }] }).state;
  assert.deepEqual(st(), ['done', 'wait', 'rest']);
  s = applyOps(s, { ops: [{ op: 'update', id: by(s, '返事').id, done: true }] }).state;
  assert.deepEqual(st(), ['done', 'done', 'ready']);
  assert.deepEqual(trail(s).map(n => n.title), ['送る', '返事', '着手']);
});

test('元の地図は変わらず、置いてある考えは動かない', () => {
  const s = example(), before = JSON.stringify(s);
  const r = applyOps(s, { ops: [{ op: 'add', id: 'x', title: '謝礼の予算' }, { op: 'link', from: 'x', to: 'reward' }] });
  assert.equal(JSON.stringify(s), before);
  for (const n of s.nodes) assert.deepEqual([find(r.state, n.id).x, find(r.state, n.id).y], [n.x, n.y]);
  assert.equal(r.state.links.at(-1).sure, false);
});

test('循環と自分自身へのつなぎは拒む', () => {
  const s = example();
  assert.equal(addLink(s, 'goal', 'reward'), false);
  assert.equal(addLink(s, 'goal', 'goal'), false);
});

test('2か所以上を壊す変更は、AIが言わなくても提案になる', () => {
  const s = example();
  assert.equal(applyOps(s, { ops: [{ op: 'remove', id: 'prof' }] }).propose, false);
  assert.equal(applyOps(s, { ops: [{ op: 'remove', id: 'prof' }, { op: 'remove', id: 'ethics' }] }).propose, true);
});

test('つながりのない考えはインボックス。考えは重ならない', () => {
  const ops = Array.from({ length: 9 }, (_, i) => [{ op: 'add', id: 'n' + i, title: 't' + i }, { op: 'link', from: 'n' + i, to: 'goal' }]).flat();
  const s = applyOps(example(), { ops }).state;
  assert.equal(inInbox(s, find(s, 'book')), true);
  const on = s.nodes.filter(n => n.x !== null);
  for (const a of on) for (const b of on) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= W || Math.abs(a.y - b.y) >= H, a.title + b.title);
});

test('壊れた入力でも落ちない。消すと話の道は親へつながる', () => {
  clean(null); clean({ nodes: [null, { id: 1 }], links: [null] });
  applyOps(empty(), null); applyOps(empty(), { ops: [null, { op: 'link' }, { op: 'update', id: 'z' }], focus: 'z', later: ['z'] });
  const s = example(); removeNode(s, 'consent');
  assert.deepEqual(trail(s).map(n => n.id), ['goal', 'ethics', 'reward']);
});

test('疲れている日は軽いもの1つだけ。いつかやりたいことは勧めない', () => {
  const s = example();
  assert.deepEqual(choices(s, 'low').map(c => c.node.id), ['book']);
  assert.ok(choices(s, 'high').length <= 3);
  assert.ok(choices(s, 'high').every(c => c.node.kind === 'task'));
  assert.equal(status(s, find(s, 'trip')), 'wish');
});

test('滞りは待ちだけ、棚卸しは5つまで。書き出しに全部の考えが載る', () => {
  const s = example();
  assert.deepEqual(stalled(s).map(n => n.id), ['prof']);
  for (const n of s.nodes) n.touched = 0;
  assert.ok(stale(s).length <= 5);
  assert.ok(stale(s).every(n => n.kind !== 'wish'));
  for (const n of s.nodes) assert.ok(outline(s).includes(n.title));
});

test('前に見えるのは今・次・数個だけ。整理しても元の場所は変わらない', () => {
  const s = example();
  assert.equal(foreground(s).next.id, 'consent');
  s.focus = 'collect';
  assert.equal(foreground(s).next.id, 'prof');
  assert.ok(foreground(s).near.length <= 4);
  s.focus = null; assert.ok(foreground(s).next);
  assert.equal(foreground(empty()).next, null);
  const before = JSON.stringify(s); tidy(s);
  assert.equal(JSON.stringify(s), before);
});
