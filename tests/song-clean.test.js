'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const { buildPlan, executePlan, titleKey } = require('../electron/song-clean')
const { commands, validate } = require('../electron/cli-catalog')

const LYRICS = '[Verse]\n젖은 신발 끈을 다시 묶고\n아무도 없는 새벽 정류장'
async function library (t) {
  const base = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'roadmusic-clean-')))
  t.after(() => fsp.rm(base, { recursive: true, force: true }))
  const root = path.join(base, 'Songs'); let stamp = 20260101000000
  const song = async (project, title, { meta = {}, files = { 'a.mp3': 'sound' }, raw } = {}) => {
    const dir = path.join(root, project, `${stamp++}_${title}`)
    await fsp.mkdir(dir, { recursive: true })
    if (meta) await fsp.writeFile(path.join(dir, 'meta.json'), raw || JSON.stringify({ title, status: 'done', ...meta }))
    for (const [name, text] of Object.entries(files)) { await fsp.mkdir(path.dirname(path.join(dir, name)), { recursive: true }); await fsp.writeFile(path.join(dir, name), text) }
    return dir
  }
  const plan = (options = {}) => buildPlan({ songsDir: root, ...options })
  return { base, root, song, plan, has: file => fs.existsSync(file) }
}
const pathsOf = (plan, kind) => plan.items.filter(item => item.kind === kind).map(item => item.path).sort()

// Every file of a folder with its content, to prove nothing in it was touched.
const snapshot = dir => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).filter(name => fs.statSync(path.join(dir, name)).isFile()).sort().map(name => [name, fs.readFileSync(path.join(dir, name), 'utf8')]))
const WORK = { 'yue-mlx/audio.flac': 'master', 'yue-mlx/score.abc': 'X:1', 'yue-mlx/latent.npy': '1', 'yue-mlx.resources.jsonl': 'log', '.x1.roadmusic-yue.json': 't' }
const OWN = { 'a.mp3': 'mp3', 'audio.flac': 'master', 'score.abc': 'X:1', 'song.lrc': 'lrc', 'background.jpg': 'art' }

test('with no final named nothing can be deleted, and takes are only listed', async t => {
  const l = await library(t)
  const a = await l.song('P', '노래 — 고음 1', { meta: { lyrics: LYRICS }, files: { ...OWN, ...WORK } }); const b = await l.song('P', '노래 — 고음 2', { meta: { lyrics: LYRICS } })
  await l.song('P', '실패한 노래', { meta: { status: 'queued' }, files: { 'score.abc': 'X:1', 'yue-mlx/latent.npy': '1' } }); await l.song('P', '중단', { meta: null, files: { 'x.npy': '1' } })
  const before = snapshot(l.root); const plan = await l.plan()
  assert.deepEqual(plan.items, []); assert.equal(plan.planId, null); assert.equal(plan.bytes, 0)
  assert.deepEqual(plan.takeGroups.map(group => [group.title, group.songs.map(song => song.dir).sort()]), [['노래', [a, b]]])
  await executePlan(plan); assert.deepEqual(snapshot(l.root), before)
})

test('a final loses only its work files and other takes; its recording, lyrics and score stay byte for byte', async t => {
  const l = await library(t)
  const final = await l.song('P', '노래 — 최종', { meta: { lyrics: LYRICS }, files: { ...OWN, ...WORK } }); const kept = { ...snapshot(final) }
  const sameLyrics = await l.song('Q', '다른 이름', { meta: { lyrics: LYRICS.replace('\n', '\n\n') } })
  const edited = await l.song('P', '노래 (수정) B', { meta: { lyrics: LYRICS.replace('새벽', '저녁') }, files: { ...OWN, ...WORK } })
  const noLyrics = await l.song('P', '노래 3')
  const failed = await l.song('P', '노래 — 실패', { meta: { status: 'queued', lyrics: LYRICS }, files: { 'score.abc': 'X:2', 'plan/plan_manifest.json': '{}', 'yue-mlx/latent.npy': '1' } })
  const spared = [
    await l.song('P', '노래 2', { meta: { lyrics: '[Verse]\n완전히 새로 쓴\n다른 가사입니다' } }), await l.song('P', '노래 — 가져옴', { meta: { imported: true, lyrics: LYRICS } }),
    await l.song('P', '노래 — 깨진 정보', { raw: '{"title":', files: {} }), await l.song('P', '노래 — 정보 없음', { meta: null }), await l.song('P', '노래 — 악보 초안', { meta: { scoreOnly: true, lyrics: LYRICS }, files: { 'score.abc': 'X:3' } })]
  const untouched = [await l.song('Q', '노래', { meta: { lyrics: '[Verse]\n이름만 같은 별개의 노래입니다' } }), await l.song('P', '딴 노래', { meta: { lyrics: '[Verse]\n전혀 관계가 없는 가사입니다' }, files: { ...OWN, ...WORK } }),
    // A failed try of a song that has no final is not this command's business.
    await l.song('P', '딴 실패', { meta: { status: 'queued' }, files: { 'yue-mlx/latent.npy': '1' } })]
  const before = [...spared, ...untouched].map(snapshot)
  const plan = await l.plan({ keep: [final] })
  assert.deepEqual(pathsOf(plan, 'take'), [sameLyrics, edited, noLyrics].sort()); assert.deepEqual(pathsOf(plan, 'failed'), [failed])
  assert.match(plan.items.find(item => item.path === failed).reason, /이어서/); assert.deepEqual(plan.skipped.map(item => item.path).sort(), [...spared].sort())
  assert.deepEqual(plan.keep[0].remains.sort(), ['meta.json', ...Object.keys(OWN)].sort())
  const result = await executePlan(plan)
  assert.equal(result.freedBytes, plan.bytes); assert.deepEqual(result.skipped, [])
  for (const name of Object.keys(WORK)) delete kept[name]
  assert.deepEqual(snapshot(final), kept); assert.deepEqual([...spared, ...untouched].map(snapshot), before)
  for (const dir of [sameLyrics, edited, noLyrics, failed]) assert.equal(l.has(dir), false, dir)
})

test('work files stay when they hold the only copy of the recording, score or lyrics', async t => {
  const l = await library(t)
  for (const [own, work] of [[{ 'audio.flac': 'other!' }, { 'yue-mlx/audio.flac': 'master' }], [{}, { 'yue-mlx/score.abc': 'X:1' }], [{ 'score.abc': 'X:1 edited' }, { 'plan/score.abc': 'X:1' }], [{}, { 'yue-mlx/sub/words.lrc': 'lyrics' }]]) {
    const final = await l.song('P', '노래', { files: { 'a.mp3': 'mp3', ...own, ...work } })
    const plan = await l.plan({ keep: [final] })
    assert.deepEqual(plan.items, [], JSON.stringify(work)); assert.equal(plan.skipped[0].path, path.join(final, Object.keys(work)[0].split('/')[0]))
    await fsp.rm(final, { recursive: true })
  }
  const linked = await l.song('P', '링크 음원', { files: { 'a.mp3': 's', 'yue-mlx/audio.flac': 'master' } })
  await fsp.symlink('yue-mlx/audio.flac', path.join(linked, 'audio.flac'))
  assert.deepEqual((await l.plan({ keep: [linked] })).items, [])
})

test('an earlier unused attempt inside a final goes with its old recording, the adopted one only when copied', async t => {
  const l = await library(t)
  const final = await l.song('P', '다시 만든 곡', { meta: { attempt: '/x/yue-mlx-attempt-2' }, files: { 'a.mp3': 's', 'audio.flac': 'new', 'score.abc': 'X:2', 'yue-mlx-attempt-2/audio.flac': 'new', 'yue-mlx/audio.flac': 'old', 'yue-mlx/score.abc': 'X:1' } })
  const plan = await l.plan({ keep: [final] })
  assert.deepEqual(pathsOf(plan, 'attempt'), [path.join(final, 'yue-mlx')]); assert.deepEqual(pathsOf(plan, 'stages'), [path.join(final, 'yue-mlx-attempt-2')])
})

test('a final brought in from outside keeps the take that still holds its score or lyrics', async t => {
  const l = await library(t)
  const final = await l.song('P', '노래 — 마스터', { meta: { imported: true } })
  const scored = await l.song('P', '노래 — 1', { meta: { lyrics: LYRICS }, files: { 'a.mp3': 's', 'score.abc': 'X:1' } }); const words = await l.song('P', '노래 — 2', { meta: { lyrics: LYRICS } }); const bare = await l.song('P', '노래 — 3')
  const plan = await l.plan({ keep: [final] })
  assert.deepEqual(plan.items.map(item => item.path), [bare]); assert.deepEqual(plan.skipped.map(item => item.path).sort(), [scored, words].sort())
})

test('the original a final was replaced from stays, leftovers of an interrupted replace go', async t => {
  const l = await library(t)
  const final = await l.song('P', '노래 — 최종', { meta: { lyrics: LYRICS } }); const take = await l.song('P', '노래 — 1', { meta: { lyrics: LYRICS } }); const other = await l.song('P', '딴 노래')
  const backup = async (name, manifest) => { const dir = path.join(l.root, 'P/.roadmusic-backups', name); await fsp.mkdir(dir, { recursive: true }); await fsp.writeFile(path.join(dir, '.roadmusic-backup.json'), JSON.stringify(manifest)); await fsp.writeFile(path.join(dir, 'a.wav'), name); return dir }
  const original = await backup('one', { schema: 2, targetFolder: path.basename(final) }); const old = await backup('two', { schema: 1, targetDir: take }); const unrelated = await backup('three', { schema: 2, targetFolder: path.basename(other) })
  const staging = []; for (const song of [final, other]) { const dir = path.join(l.root, 'P', `.${path.basename(song)}.staging-a1B2c3`); await fsp.mkdir(dir); await fsp.writeFile(path.join(dir, 'a.wav'), 'copy'); staging.push(dir) }
  const plan = await l.plan({ keep: [final] })
  assert.deepEqual(pathsOf(plan, 'backup'), [old]); assert.deepEqual(pathsOf(plan, 'temporary'), [staging[0]]); assert.deepEqual(plan.skipped.map(item => item.path), [original])
  // The take changed and stays, so the recording it could be restored from stays too.
  await fsp.writeFile(path.join(take, 'a.mp3'), 'changed'); await executePlan(plan)
  for (const dir of [take, old, original, unrelated, staging[1]]) assert.ok(l.has(dir), dir)
  assert.equal(l.has(staging[0]), false)
  await executePlan(await l.plan({ keep: [final] })); assert.equal(l.has(take), false); assert.equal(l.has(old), false); assert.ok(l.has(original))
})

test('a take that changed or became a link after the preview is left alone', async t => {
  const l = await library(t)
  const final = await l.song('P', '노래 — 최종', { meta: { lyrics: LYRICS } })
  const edited = await l.song('P', '노래 — 1', { meta: { lyrics: LYRICS } }); const swapped = await l.song('P', '노래 — 2', { meta: { lyrics: LYRICS } })
  const plan = await l.plan({ keep: [final] })
  await fsp.writeFile(path.join(edited, 'a.mp3'), 'a newer recording')
  const outside = path.join(l.base, 'outside'); await fsp.rename(swapped, outside); await fsp.symlink(outside, swapped)
  const songs = []; const result = await executePlan(plan, { onSongRemoved: async dir => songs.push(dir) })
  assert.equal(result.removed.length, 0); assert.equal(result.skipped.length, 2); assert.deepEqual(songs, [])
  assert.ok(l.has(path.join(edited, 'a.mp3'))); assert.ok(l.has(path.join(outside, 'a.mp3')))
})

test('nothing goes once the final changed or disappeared after the preview', async t => {
  const l = await library(t)
  for (const change of [dir => fsp.rm(dir, { recursive: true }), dir => fsp.rm(path.join(dir, 'audio.flac')), dir => fsp.writeFile(path.join(dir, 'a.mp3'), '')]) {
    const final = await l.song('P', '노래 — 최종', { meta: { lyrics: LYRICS }, files: { ...OWN, ...WORK } }); const other = await l.song('P', '노래 — 1', { meta: { lyrics: LYRICS } })
    const plan = await l.plan({ keep: [final] }); await change(final)
    await assert.rejects(executePlan(plan), error => error.code === 'PLAN_EXPIRED')
    assert.ok(l.has(path.join(other, 'a.mp3')))
    for (const dir of [final, other]) await fsp.rm(dir, { recursive: true, force: true })
  }
})

test('even a wrong plan cannot delete the recording, lyrics or score of a final', async t => {
  const l = await library(t)
  const final = await l.song('P', '노래', { files: OWN }); const before = snapshot(final); const plan = await l.plan({ keep: [final] })
  for (const target of [final, path.dirname(final), ...['a.mp3', 'audio.flac', 'score.abc', 'song.lrc', 'meta.json'].map(name => path.join(final, name))]) plan.items.push({ kind: 'stages', path: target, bytes: 0 })
  const result = await executePlan(plan)
  assert.equal(result.removed.length, 0); assert.equal(result.skipped.length, 7); for (const item of result.skipped) assert.match(item.reason, /최종본의 음원/)
  assert.deepEqual(snapshot(final), before)
})

test('a project limits every deletion and matches a composed Korean name', async t => {
  const l = await library(t)
  const final = await l.song('한글'.normalize('NFD'), '노래', { meta: { lyrics: LYRICS } }); const elsewhere = await l.song('Q', '노래', { meta: { lyrics: LYRICS } })
  assert.deepEqual((await l.plan({ project: '한글'.normalize('NFC'), keep: [final] })).items, [])
  assert.deepEqual(pathsOf(await l.plan({ keep: [final] }), 'take'), [elsewhere])
})

test('takes that share a hard-linked file are all removed', async t => {
  const l = await library(t)
  const final = await l.song('P', '노래 — 최종', { meta: { lyrics: LYRICS } }); const one = await l.song('P', '노래 — 1', { meta: { lyrics: LYRICS } }); const two = await l.song('P', '노래 — 2', { meta: { lyrics: LYRICS } })
  await fsp.link(path.join(one, 'a.mp3'), path.join(two, 'b.mp3'))
  const result = await executePlan(await l.plan({ keep: [final] }))
  assert.deepEqual(result.skipped, []); assert.equal(result.removed.length, 2)
})

test('a song that cannot be a final is refused instead of interpreted', async t => {
  const l = await library(t)
  const silent = await l.song('P', '소리 없음', { files: {} }); const empty = await l.song('P', '빈 음원', { files: { 'a.mp3': '' } }); const broken = await l.song('P', '깨진 정보', { raw: '{"title":' })
  for (const options of [{ keep: [silent] }, { keep: [empty] }, { keep: [broken] }, { keep: [l.base] }, { keep: ['/'] }, { project: '없는 프로젝트' }]) {
    await assert.rejects(l.plan(options), error => error.code === 'INVALID_ARGUMENT', JSON.stringify(options))
  }
})

test('a song with one recording is offered only when naming it final would free something', async t => {
  const l = await library(t)
  const work = await l.song('P', '작업 자료 있음', { files: { 'a b#.mp3': 's', 'yue-mlx/latent.npy': '1' } }); const retried = await l.song('P', '실패 뒤 성공', { meta: { lyrics: LYRICS } })
  await l.song('P', '실패 뒤 성공 — 1', { meta: { status: 'queued', lyrics: LYRICS }, files: {} }); await l.song('P', '깨끗한 곡'); await l.song('P', '가져온 곡', { meta: { imported: true }, files: { 'a.mp3': 's', 'result.json': '{}' } })
  const { takeGroups } = await l.plan()
  assert.deepEqual(takeGroups.map(group => group.songs[0].dir).sort(), [work, retried].sort())
  assert.match(takeGroups.find(group => group.songs[0].dir === work).songs[0].audioUrl, /^file:.*a%20b%23\.mp3$/)
})

// The window, with just enough of a page to press its buttons.
function cleanScreen (preview, clean, { confirmed = true } = {}) {
  const make = tag => ({ tag, children: [], dataset: {}, classes: new Set(), listeners: {}, textContent: '', disabled: false,
    classList: { add (...names) { for (const name of names) this.owner.classes.add(name) }, remove (...names) { for (const name of names) this.owner.classes.delete(name) }, toggle (name, on) { this.owner.classes[on ? 'add' : 'delete'](name) } },
    append (...items) { this.children.push(...items) }, replaceChildren (...items) { this.children = items }, setAttribute () {}, focus () {}, showModal () { this.open = true }, close () { this.open = false; this.onclose() },
    all () { return this.children.flatMap(item => [item, ...item.all()]) }, querySelectorAll () { return this.all().filter(item => item.tag === 'input' && item.checked) }, words () { return [this, ...this.all()].map(item => item.textContent).join('|') } })
  const element = tag => { const item = make(tag); item.classList.owner = item; return item }
  const nodes = {}; const calls = { confirms: [], released: [], cleaned: [], toasts: [], problems: [], refreshed: 0 }
  const context = { document: { createElement: element }, $: id => nodes[id] || (nodes[id] = element(id)), window: { yue: { cleanPreview: async input => preview(input), clean: async id => { calls.cleaned.push(id); return clean() } } },
    confirm: text => { calls.confirms.push(text); return confirmed }, releaseMini: dir => calls.released.push(dir), refresh: async () => { calls.refreshed += 1 }, toast: text => calls.toasts.push(text), showProblem: (...args) => calls.problems.push(args), clock: String, selected: { dir: '/s/b' }, miniPlayer: {} }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../renderer/song-clean.js'), 'utf8'), context)
  const settle = () => new Promise(resolve => setImmediate(resolve))
  return { $: context.$, calls, context, press: async id => { context.$(id).onclick(); await settle(); await settle() }, tick: dir => { const box = context.$('cleanGroups').all().find(item => item.tag === 'input' && item.value === dir); box.checked = true; box.onchange() } }
}
const take = (dir, extra) => ({ dir, title: dir, project: 'P', bytes: 10, audioUrl: 'file:///x', ...extra })
const GROUPS = { ok: true, takeGroups: [{ title: '노래', count: 2, bytes: 20, songs: [take('/s/a'), take('/s/b')] }, { title: '가져온 곡', count: 2, bytes: 20, songs: [take('/s/c', { imported: true }), take('/s/d', { imported: true })] }] }
const PLAN = { ok: true, planId: 'p', bytes: 2e6, keep: [{ dir: '/s/a', title: '남길 곡', remains: ['a.mp3', 'score.abc'] }], items: [{ kind: 'take', path: '/s/b', title: '지울 곡', reason: '이유', bytes: 2e6 }, { kind: 'stages', path: '/s/a/yue-mlx', title: '남길 곡', reason: '작업', bytes: 1 }], skipped: [{ path: '/s/z', title: '남는 곡', reason: '남기는 이유' }], takeGroups: [] }

test('the app deletes only after a final is ticked, the list is shown and the deletion is confirmed', async () => {
  const asked = []; const ui = cleanScreen(input => { asked.push(input); return input.keep ? PLAN : GROUPS }, () => ({ ok: true, removed: [{ path: '/s/b' }], skipped: [], freedBytes: 2e6 }))
  await ui.press('openClean')
  assert.equal(ui.$('cleanDialog').open, true); assert.equal(ui.$('cleanCheck').disabled, true); assert.doesNotMatch(ui.$('cleanGroups').words(), /\/s\/c/); assert.match(ui.$('cleanGroups').words(), /1곡은 자동으로/)
  await ui.press('cleanCheck'); assert.equal(asked.length, 1)
  ui.tick('/s/a'); assert.equal(ui.$('cleanCheck').disabled, false)
  await ui.press('cleanCheck'); assert.deepEqual([...asked[1].keep], ['/s/a'])
  for (const words of [/남길 곡/, /a\.mp3, score\.abc/, /지울 곡/, /yue-mlx/, /남기는 이유/]) assert.match(ui.$('cleanList').words(), words)
  assert.deepEqual(ui.calls.cleaned, [])
  await ui.press('cleanRun')
  assert.match(ui.calls.confirms[0], /영구 삭제/); assert.deepEqual(ui.calls.cleaned, ['p']); assert.deepEqual(ui.calls.released, ['/s/b'])
  assert.equal(ui.$('cleanDialog').open, false); assert.equal(ui.context.selected, null); assert.equal(ui.calls.refreshed, 1); assert.equal(ui.calls.toasts.length, 1)
})

test('the app deletes nothing when the confirmation is refused, and shows why a list expired', async () => {
  const refused = cleanScreen(input => input.keep ? PLAN : GROUPS, () => assert.fail('deleted'), { confirmed: false })
  await refused.press('openClean'); refused.tick('/s/a'); await refused.press('cleanCheck'); await refused.press('cleanRun')
  assert.deepEqual(refused.calls.cleaned, []); assert.equal(refused.$('cleanDialog').open, true)
  const expired = cleanScreen(input => input.keep ? PLAN : GROUPS, () => ({ ok: false, message: '최종본이 바뀌었습니다' }))
  await expired.press('openClean'); expired.tick('/s/a'); await expired.press('cleanCheck'); await expired.press('cleanRun')
  assert.equal(expired.$('cleanMessage').textContent, '최종본이 바뀌었습니다'); assert.equal(expired.calls.refreshed, 0)
  await expired.press('cleanRun'); assert.equal(expired.calls.cleaned.length, 1)
})

test('titles of takes reduce to the song they belong to', () => {
  for (const title of ['03 - 노래', '노래 — YuE 고음 +3반음', '노래 (OST-01) A', '노래 B', '노래 2', '노래']) assert.equal(titleKey(title), '노래', title)
  assert.notEqual(titleKey('노래방'), '노래')
})

test('a clean plan runs once, only while idle, and only with confirmation', async () => {
  assert.equal(commands['songs:clean'].destructive, true); assert.notEqual(commands['songs:clean-preview'].destructive, true)
  for (const params of [{}, { planId: '../..' }]) assert.throws(() => validate('songs:clean', params), error => error.code === 'INVALID_ARGUMENT')
  assert.throws(() => validate('songs:clean-preview', { keep: ['relative/song'] }), error => error.code === 'INVALID_ARGUMENT')
  assert.throws(() => validate('songs:clean-preview', { remove: ['/s/a'] }), error => error.code === 'INVALID_ARGUMENT')
  const main = fs.readFileSync(path.join(__dirname, '../electron/main.js'), 'utf8')
  const handlers = {}; let busy = false; let expired = false; let runs = 0
  const context = { ipcMain: { handle: (channel, fn) => { handlers[channel] = fn } }, updateBusy: () => busy, ensureSongsDir: async () => '/s', activeWork: 0, failed: [], sendQueue () {}, log () {}, dropSongLifecycle: async () => {},
    songClean: { buildPlan: async () => ({ planId: 'p', root: '/s', keep: [{ dir: '/s/k', signature: 'secret' }], items: [{ path: '/s/a', signature: 'secret' }], bytes: 1 }), executePlan: async () => { runs += 1; if (expired) throw Object.assign(new Error('changed'), { code: 'PLAN_EXPIRED' }); return { removed: [], skipped: [], freedBytes: 0 } } } }
  vm.runInNewContext(main.slice(main.indexOf('let songCleanPlan = null'), main.indexOf('// Already installed and the C drive')), context)
  const shown = await handlers['songs:clean-preview'](null, {})
  assert.equal(shown.items[0].signature, undefined); assert.equal(shown.keep[0].signature, undefined); assert.equal(shown.root, undefined)
  busy = true; assert.equal((await handlers['songs:clean'](null, 'p')).ok, false); busy = false
  assert.equal((await handlers['songs:clean'](null, 'other')).code, 'PLAN_EXPIRED')
  assert.equal((await handlers['songs:clean'](null, 'p')).ok, true)
  assert.equal((await handlers['songs:clean'](null, 'p')).code, 'PLAN_EXPIRED'); assert.equal(runs, 1)
  expired = true; await handlers['songs:clean-preview'](null, {})
  assert.equal((await handlers['songs:clean'](null, 'p')).code, 'PLAN_EXPIRED'); assert.equal(context.activeWork, 0)
})
