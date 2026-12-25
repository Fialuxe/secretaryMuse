// 本物の workerd の上で、公式のMCPクライアントを使って通しで確かめる: npm run test:worker
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const KEY = 'test-key-for-local-only-0123456789', at = 'http://localhost:8787', bearer = { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' };
const dev = spawn('npx', ['wrangler', 'dev', '--port', '8787', '--var', `KEY:${KEY}`, '--persist-to', mkdtempSync(`${tmpdir()}/map-`)], { detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
let log = ''; for (const s of [dev.stdout, dev.stderr]) s.on('data', d => { log += d; });
const ok = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { process.exitCode = 1; console.log('NG  ', name, '\n', e.message); } };
const api = async (m, p, body, headers = bearer) => { const r = await fetch(at + p, { method: m, headers, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
try {
  for (let i = 0; ; i++) { try { await fetch(`${at}/api/map`); break; } catch { if (i > 150) throw new Error(`起動しない\n${log}`); await new Promise(r => setTimeout(r, 200)); } }
  const connect = async opt => { const c = new Client({ name: 'muse-test', version: '1' }), t = new StreamableHTTPClientTransport(new URL(`${at}/mcp`), opt); await c.connect(t); return c; };
  const call = async (c, name, args = {}) => { const r = await c.callTool({ name, arguments: args }); return { error: !!r.isError, ...JSON.parse(r.content[0].text) }; };
  let c;
  await ok('鍵が無い・違うと、読めも書けもしない', async () => {
    assert.equal((await api('GET', '/api/map', null, {})).status, 401);
    assert.equal((await api('POST', '/api/change', { ops: [] }, { authorization: 'Bearer x' })).status, 401);
    const r = await fetch(`${at}/mcp`, { method: 'POST', body: '{}' }); assert.equal(r.status, 401); assert.match(r.headers.get('www-authenticate'), /resource_metadata/);
    await assert.rejects(connect({ requestInit: { headers: { authorization: 'Bearer wrong' } } }));
  });
  await ok('合言葉をそのまま鍵にしてつながる', async () => {
    c = await connect({ requestInit: { headers: { authorization: `Bearer ${KEY}` } } });
    assert.match(c.getInstructions(), /決めるのは本人/);
    assert.deepEqual((await c.listTools()).tools.map(t => t.name), ['look_at_map', 'change_map', 'undo_last_change']);
    assert.deepEqual((await call(c, 'look_at_map')).nodes, []);
  });
  await ok('JSONだけを受け取る相手、案内を根元に探しに来る相手も断らない', async () => {
    const r = await fetch(`${at}/mcp`, { method: 'POST', headers: { ...bearer, accept: 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
    assert.equal(r.status, 200); assert.equal((await r.json()).result.tools.length, 3);
    assert.match((await (await fetch(`${at}/.well-known/oauth-protected-resource`)).json()).resource, /\/mcp$/);
  });
  await ok('話したことを地図に写し、進み具合を読む', async () => {
    const r = await call(c, 'change_map', { said: '卒論やばい、田中のデータ待ち', focus: 'w', ops: [{ op: 'add', id: 'g', title: '卒論' }, { op: 'add', id: 'a', title: '自分の図', in: 'g' }, { op: 'add', id: 'w', title: '田中のデータ', kind: 'wait', who: '田中', days: 7, in: 'g' }, { op: 'add', id: 'z', title: '残りの図', in: 'g' }, { op: 'link', from: 'w', to: 'z', sure: true }] });
    assert.equal(r.ok, true); const m = await call(c, 'look_at_map');
    assert.deepEqual(m.can_do_now.map(n => n.title), ['自分の図']); assert.equal(m.waiting[0].days, 7); assert.equal(m.here.said, '卒論やばい、田中のデータ待ち');
  });
  await ok('見つからない id では変えず、大きな組み替えは確認を求める', async () => {
    const before = (await api('GET', '/api/map')).state.rev, id = t => c && call(c, 'look_at_map').then(m => m.nodes.find(n => n.title === t).id);
    assert.equal((await call(c, 'change_map', { ops: [{ op: 'add', title: 'x', in: 'nai' }] })).error, true);
    const big = { ops: [{ op: 'remove', id: await id('自分の図') }, { op: 'remove', id: await id('残りの図') }] }, r = await call(c, 'change_map', big);
    assert.equal(r.needs_confirmation, true); assert.equal((await api('GET', '/api/map')).state.rev, before);
    assert.equal((await call(c, 'change_map', { ...big, confirmed: true })).ok, true);
    assert.equal((await call(c, 'undo_last_change')).ok, true); assert.equal((await call(c, 'look_at_map')).nodes.length, 4);
  });
  await ok('画面と同時に変えても、黙って上書きしない', async () => {
    const { state } = await api('GET', '/api/map'), w = state.nodes.find(n => n.title === '田中のデータ').id;
    await call(c, 'change_map', { ops: [{ op: 'update', id: w, done: true }] });
    const old = await api('PUT', '/api/map', { form: 4, base: state.rev, state: { ...state, rev: 'page1' } }); assert.equal(old.status, 409); assert.equal(old.state.nodes.find(n => n.id === w).done, true);
    const page = (rev, edit) => { const s = structuredClone(old.state); edit(s); return { ...s, rev }; };
    // 名前を変えた後は、それを消さないように断り、何を変えたかを言う
    assert.equal((await api('PUT', '/api/map', { form: 4, base: old.state.rev, state: page('page2', s => { s.nodes[0].title = '卒業論文'; }) })).status, 200);
    const no = await call(c, 'undo_last_change'); assert.equal(no.ok, false); assert.match(no.message, /卒業論文/);
    assert.equal((await api('PUT', '/api/map', { base: 'page2', state: page('old', () => {}) })).status, 426); // 開いたままの古い画面
    // 見る場所を変え、並べ直しただけなら戻せる。並べた場所は残る
    assert.equal((await api('PUT', '/api/map', { form: 4, base: 'page2', state: page('page3', s => { s.focus = null; s.at = null; s.nodes[0].x = 777; }) })).status, 200);
    assert.equal((await call(c, 'undo_last_change')).ok, true);
    const now = (await api('GET', '/api/map')).state; assert.equal(now.nodes.find(n => n.id === w).done, false); assert.equal(now.nodes[0].x, 777); assert.equal(now.at, null);
  });
  await ok('日付・分かれ目・習慣を受け取り、間違いは書かずに理由を返す', async () => {
    const add = (o) => ({ op: 'add', ...o }), day = n => new Date(Date.now() + 9 * 36e5 + n * 864e5).toISOString().slice(0, 10);
    const r = await call(c, 'change_map', { focus: 'solo', ops: [add({ id: 'p', title: '動画', by: day(20) }), add({ id: 'j', title: '続けるか決まる', in: 'p', on: [day(5)] }), add({ id: 'a', title: '直してもらう', in: 'p' }), add({ id: 'b', title: '自分で直す', in: 'p' }),
      { op: 'link', from: 'j', to: 'a', when: '続ける', sure: true }, { op: 'link', from: 'j', to: 'b', when: '抜ける', sure: true }, add({ id: 'h', title: '散歩', kind: 'habit', in: 'p' }), add({ id: 'solo', title: '電池を買う', maybe: [day(5), `${day(7)}..`] })] });
    assert.equal(r.ok, true, r.message); assert.match(r.message, /focus は動かしていません/);
    const m = r.map, id = t => m.nodes.find(n => n.title === t).id;
    assert.deepEqual(m.undecided[0].options.map(o => [o.result, o.leads_to[0]]), [['続ける', '直してもらう'], ['抜ける', '自分で直す']]);
    assert.deepEqual([m.same_day[0].items.length, m.same_day[0].kind], [2, '予定が重なる']); assert.equal(m.habits[0].done_today, false); assert.ok(m.can_do_now.some(n => n.title === '電池を買う'));
    for (const [ops, say] of [[[{ op: 'update', id: id('続けるか決まる'), done: true }], /「続ける」か「抜ける」/], [[{ op: 'update', id: id('動画'), by: '12/28' }], /YYYY-MM-DD/]]) { const x = await call(c, 'change_map', { ops }); assert.equal(x.ok, false); assert.match(x.message, say); }
    const d = await call(c, 'change_map', { ops: [{ op: 'update', id: id('続けるか決まる'), result: '抜ける' }, { op: 'update', id: id('散歩'), done: true }] });
    assert.deepEqual(['直してもらう', '自分で直す', '散歩'].map(t => d.map.nodes.find(n => n.title === t).status), ['off', 'ready', 'habit']); assert.equal(d.map.habits[0].done_today, true);
    assert.equal((await call(c, 'undo_last_change')).ok, true); assert.equal((await call(c, 'undo_last_change')).ok, true);
  });
  await ok('MCPの無い相手は、APIで同じことができる', async () => {
    assert.equal((await api('POST', '/api/change', { ops: [{ op: 'add', title: '本を返す' }] })).ok, true);
    assert.equal((await api('GET', '/api/look')).not_connected_yet[0].title, '本を返す');
    assert.equal((await api('POST', '/api/undo')).ok, true);
  });
  await ok('OAuthでサインインしてつながる。合言葉が違えば通さない', async () => {
    let info, tokens, verifier, go; const back = 'http://localhost:9999/cb';
    const authProvider = { redirectUrl: back, clientMetadata: { client_name: '<b>Muse</b>', redirect_uris: [back], token_endpoint_auth_method: 'none' }, clientInformation: () => info, saveClientInformation: v => { info = v; }, tokens: () => tokens, saveTokens: v => { tokens = v; }, redirectToAuthorization: u => { go = u; }, saveCodeVerifier: v => { verifier = v; }, codeVerifier: () => verifier };
    const t = new StreamableHTTPClientTransport(new URL(`${at}/mcp`), { authProvider });
    await assert.rejects(new Client({ name: 'm', version: '1' }).connect(t));
    const page = await fetch(go), html = await page.text(); assert.equal(page.status, 200); assert.ok(!html.includes('<b>Muse')); assert.match(html, /localhost/);
    const handle = html.match(/name="handle" value="([^"]+)"/)[1], cookie = page.headers.getSetCookie().map(x => x.split(';')[0]).join('; ');
    const post = key => fetch(`${at}/authorize`, { method: 'POST', redirect: 'manual', headers: { cookie, origin: at }, body: new URLSearchParams({ handle, key }) });
    assert.equal((await post('chigau')).status, 403);
    const done = await post(KEY); assert.equal(done.status, 302, await done.text());
    await t.finishAuth(new URL(done.headers.get('location')).searchParams.get('code'));
    const m = new Client({ name: 'm', version: '1' }); await m.connect(new StreamableHTTPClientTransport(new URL(`${at}/mcp`), { authProvider }));
    assert.equal((await call(m, 'look_at_map')).nodes.length, 4); assert.notEqual(tokens.access_token, KEY); assert.ok(tokens.refresh_token);
    assert.equal((await api('GET', '/api/map', null, { authorization: `Bearer ${tokens.access_token}` })).status, 401); // ミューズの鍵で画面の保存先は触れない
  });
  if (process.argv.includes('--hold')) { console.log('hold'); await new Promise(r => setTimeout(r, 40000)); }
} catch (e) { process.exitCode = 1; console.log('NG  ', e.message); }
if (process.exitCode) console.log(log.slice(-2500));
process.kill(-dev.pid);
