'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const { commands, validate } = require('../electron/cli-catalog')

const main = fs.readFileSync(path.join(__dirname, '../electron/main.js'), 'utf8')
const write = async (file, text = 'x') => { await fsp.mkdir(path.dirname(file), { recursive: true }); await fsp.writeFile(file, text) }

async function fixture (t, overrides = {}) {
  const root = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'roadmusic-remove-')))
  t.after(() => fsp.rm(root, { recursive: true, force: true }))
  const engines = path.join(root, 'engines'), hf = path.join(root, 'shared-hf')
  const p = { runtime: path.join(root, 'runtime'), aceRoot: path.join(engines, 'ace-step'), yueMlxRoot: path.join(engines, 'yue-mlx'), yueFtwRoot: path.join(engines, 'yue-ftw') }
  await write(path.join(p.aceRoot, 'src/model'), 'ace!')
  await write(path.join(p.yueMlxRoot, 'venv/bin/python')); await write(path.join(p.yueMlxRoot, 'models/ar'), '12345')
  await write(path.join(p.yueFtwRoot, 'models/ar'), '123456789')
  await write(path.join(root, 'Songs/내 노래/노래.mp3'), 'song')
  await write(path.join(p.runtime, 'uv')); await write(path.join(p.runtime, 'python/bin/python3'))
  let settings = { aceInstalled: true, yueMlxInstalled: true, yueFtwInstalled: true, safeMode: { 'yue-ftw': true, ace: true }, ...overrides.settings }
  let remove
  const context = { fsp, path, setTimeout, log () {}, paths: () => p, exists: async file => fs.existsSync(file), settingsSync: () => settings, readSettings: async () => settings,
    writeSettings: async patch => { settings = { ...settings, ...patch } }, findYueModels: () => overrides.hf ? hf : null, YUE_REPOS: ['m-a-p/YuE2-3B', 'm-a-p/YuE2-Vae'],
    ENGINES: { ace: { name: 'ACE' }, yue: { name: 'YuE2' }, 'yue-mlx': { name: 'YuE2 MLX' }, 'yue-ftw': { name: 'FTW v2' } },
    setupRunning: 0, currentJob: null, queue: [], activeWork: 0, worker: null, workerEngine: null, stopWorker () {}, ffmpegFound: 'x',
    ipcMain: { handle: (channel, handler) => { if (channel === 'engines:remove') remove = id => handler(null, id) } }, ...overrides.context }
  vm.runInNewContext(main.slice(main.indexOf('async function engineFiles'), main.indexOf("ipcMain.handle('engines:install'")), context)
  return { root, p, hf, context, remove, settings: () => settings, has: file => fs.existsSync(file), files: async id => JSON.parse(JSON.stringify(await context.engineFiles(id))) }
}

test('removing an engine deletes exactly the listed folder and leaves songs, shared tools and other engines', async t => {
  const f = await fixture(t)
  const listed = await f.files('yue-ftw')
  assert.deepEqual(listed, [{ path: f.p.yueFtwRoot, bytes: 9 }])
  const result = await f.remove('yue-ftw')
  assert.equal(result.ok, true); assert.equal(result.freedBytes, 9)
  assert.equal(f.has(f.p.yueFtwRoot), false)
  for (const file of [f.p.yueMlxRoot, f.p.aceRoot, path.join(f.p.runtime, 'uv'), path.join(f.p.runtime, 'python'), path.join(f.root, 'Songs/내 노래/노래.mp3')]) assert.ok(f.has(file), file)
  assert.equal(f.settings().yueFtwInstalled, false); assert.equal(f.settings().yueMlxInstalled, true)
  assert.deepEqual(JSON.parse(JSON.stringify(f.settings().safeMode)), { ace: true })
  assert.equal((await f.remove('yue-ftw')).ok, false, 'nothing is left to remove')
})

test('YuE2 stays while FTW v2 still needs its runtime', async t => {
  const f = await fixture(t)
  const blocked = await f.remove('yue-mlx')
  assert.equal(blocked.ok, false); assert.deepEqual([...blocked.dependents], ['yue-ftw'])
  assert.ok(f.has(path.join(f.p.yueMlxRoot, 'models/ar'))); assert.equal(f.settings().yueMlxInstalled, true)
  await f.remove('yue-ftw')
  assert.equal((await f.remove('yue-mlx')).ok, true); assert.equal(f.has(f.p.yueMlxRoot), false)
})

test('removal is refused while work runs or waits, and from a profile that borrows its engines', async t => {
  for (const context of [{ currentJob: {} }, { queue: [{}] }, { activeWork: 1 }, { setupRunning: 1 }]) {
    const f = await fixture(t, { context })
    assert.equal((await f.remove('yue-ftw')).ok, false); assert.ok(f.has(f.p.yueFtwRoot))
  }
  const borrowed = await fixture(t, { settings: { sharedRuntime: true } })
  assert.equal((await borrowed.remove('yue-ftw')).ok, false); assert.ok(borrowed.has(borrowed.p.yueFtwRoot))
  assert.equal((await borrowed.remove('cuda')).ok, false)
})

test('an idle worker is stopped before the files it uses are deleted', async t => {
  const worker = new EventEmitter(); let f, presentAtStop = null
  f = await fixture(t, { context: { worker, workerEngine: 'yue-mlx', stopWorker: () => { presentAtStop = f.has(f.p.yueFtwRoot); setImmediate(() => worker.emit('close')) } } })
  assert.equal((await f.remove('yue-ftw')).ok, true)
  assert.equal(presentAtStop, true)
})

test('a linked engine folder loses only the link, never the files behind it', async t => {
  const f = await fixture(t)
  const real = path.join(f.root, 'elsewhere'); await fsp.rename(f.p.yueFtwRoot, real); await fsp.symlink(real, f.p.yueFtwRoot)
  assert.deepEqual(await f.files('yue-ftw'), [{ path: f.p.yueFtwRoot, bytes: 0 }])
  assert.equal((await f.remove('yue-ftw')).ok, true)
  assert.equal(f.has(f.p.yueFtwRoot), false); assert.ok(f.has(path.join(real, 'models/ar')))
})

test('Windows YuE2 removes its environment and its two models but nothing else in a shared cache', async t => {
  const f = await fixture(t, { hf: true, settings: { setupDone: true } })
  const hub = path.join(f.hf, 'hub'), venv = path.join(f.p.runtime, 'venv')
  await write(path.join(venv, 'Scripts/python.exe'))
  for (const name of ['models--m-a-p--YuE2-3B', 'models--m-a-p--YuE2-Vae', 'models--other--model']) await write(path.join(hub, name, 'weights'))
  await f.context.writeSettings({ ffmpeg: path.join(venv, 'ffmpeg.exe') })
  assert.equal((await f.remove('yue')).ok, true)
  assert.deepEqual(await fsp.readdir(hub), ['models--other--model'])
  assert.equal(f.has(venv), false); assert.ok(f.has(path.join(f.p.runtime, 'uv')))
  assert.equal(f.settings().setupDone, false); assert.equal(f.settings().ffmpeg, null)
})

test('a YuE2 cache that Road Music never installed is not offered for removal', async t => {
  const f = await fixture(t, { hf: true })
  await write(path.join(f.hf, 'hub/models--m-a-p--YuE2-3B/weights'))
  assert.deepEqual(await f.files('yue'), [])
  assert.equal((await f.remove('yue')).ok, false)
  assert.ok(f.has(path.join(f.hf, 'hub/models--m-a-p--YuE2-3B/weights')))
})

test('the CLI exposes removal only as a confirmed destructive command', () => {
  const entry = Object.values(commands).find(item => item.command === 'engines:remove') || commands['engines:remove']
  assert.equal(entry.destructive, true)
  assert.deepEqual(validate('engines:remove', { id: 'yue-ftw' }).args, ['yue-ftw'])
  for (const params of [{}, { id: '../songs' }, { id: 'yue-ftw', path: '/' }]) assert.throws(() => validate('engines:remove', params), error => error.code === 'INVALID_ARGUMENT')
})
