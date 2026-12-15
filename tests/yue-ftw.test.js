'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const { validate } = require('../electron/cli-catalog')
const { preparePreview } = require('../electron/cli-generation')

const root = path.join(__dirname, '..')
const main = fs.readFileSync(path.join(root, 'electron/main.js'), 'utf8')
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8')
const python = (code, env = {}) => {
  const result = spawnSync('python3', ['-c', code, path.join(root, 'python')], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', ...env } })
  assert.equal(result.status, 0, result.stderr || result.stdout)
}

test('FTW v2 is a public YuE engine with the MLX runtime options and the official guide checks', () => {
  assert.deepEqual(validate('engines:install', { id: 'yue-ftw' }).args, ['yue-ftw'])
  const input = { engine: 'yue-ftw', style: 'Korean rock ballad, female vocal, guitar', lyrics: '[Verse]\n너를 불러', bpm: 76, runtime: { precision: 'bf16' } }
  const result = preparePreview(validate('song:generate', input).paramsValue)
  assert.equal(result.valid, true)
  assert.equal(result.requests[0].engine, 'yue-ftw')
  assert.equal(result.effective.runtime.precision, 'bf16')
  assert.equal(result.effective.advanced.cfgScale, 1)
  assert.equal(result.officialGuide.advice, 0)
})

test('the desktop and the Python runtime pin the same FTW v2 revision', () => {
  const runtime = fs.readFileSync(path.join(root, 'python/yue_ftw_runtime.py'), 'utf8')
  assert.equal(main.match(/const YUE_FTW_REVISION = '([a-f0-9]{40})'/)[1], runtime.match(/MODEL_REVISION = "([a-f0-9]{40})"/)[1])
})

test('FTW v2 counts as installed only with its own pinned model and a working YuE2 runtime', async t => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'roadmusic-ftw-'))
  t.after(() => fsp.rm(dir, { recursive: true, force: true }))
  const model = path.join(dir, 'models'); await fsp.mkdir(model)
  for (const name of ['conversion.json', 'config.json', 'ar-8bit.safetensors', 'ar-bf16.safetensors', 'nar-bf16.safetensors', 'qwen.tiktoken']) await fsp.writeFile(path.join(model, name), 'x')
  const p = { yueFtwRoot: dir, yueFtwManifest: path.join(dir, 'paths.json') }
  let base = true
  const context = { fs, path, exists: async file => fs.existsSync(file), paths: () => p, MLX_YUE_COMMIT: 'c', YUE_FTW_REVISION: 'r', yueMlxInstalled: async () => base }
  vm.runInNewContext(main.slice(main.indexOf('function yueFtwManifest'), main.indexOf('// Checked before the first byte')), context)
  const write = source => fsp.writeFile(p.yueFtwManifest, JSON.stringify({ schema: 1, model, source }))
  assert.equal(await context.yueFtwInstalled(), false)
  await write({ runtimeCommit: 'c', modelRevision: 'r' }); assert.equal(await context.yueFtwInstalled(), true)
  base = false; assert.equal(await context.yueFtwInstalled(), false); base = true
  await write({ runtimeCommit: 'c', modelRevision: 'base-yue2' }); assert.equal(await context.yueFtwInstalled(), false)
  await write({ runtimeCommit: 'c', modelRevision: 'r' }); await fsp.unlink(path.join(model, 'nar-bf16.safetensors'))
  assert.equal(await context.yueFtwInstalled(), false)
})

test('songs made with FTW v2 keep their engine when shown, edited or replayed', () => {
  const context = { ENGINES: { ace: {}, yue: {}, 'yue-mlx': {}, 'yue-ftw': {} }, currentJob: null }
  vm.runInNewContext(main.slice(main.indexOf('function canonicalEngineId'), main.indexOf('// On a Mac ACE-Step')), context)
  assert.equal(context.canonicalEngineId('YuE2 FTW v2'), 'yue-ftw')
  assert.equal(context.canonicalEngineId('YuE2 MLX'), 'yue-mlx')
  const ui = vm.createContext({ document: {} })
  vm.runInContext(app.slice(app.indexOf('const ENGINE_NAMES'), app.indexOf('let enginesInstalled')), ui)
  assert.equal(vm.runInContext("engineIdFromSong({ engineId: 'yue-ftw' })", ui), 'yue-ftw')
  assert.equal(vm.runInContext("engineIdFromSong({ engine: 'YuE2 FTW v2' })", ui), 'yue-ftw')
  assert.equal(vm.runInContext("SCORE_ENGINES[0]", ui), 'yue-mlx', 'YuE2 stays the default')
})

test('the FTW launcher repins content and layer count in memory and still rejects other models', () => {
  python(String.raw`
import sys, types
sys.path.insert(0, sys.argv[1])
lyra = types.ModuleType('lyra'); conversion = types.ModuleType('lyra.conversion'); ar = types.ModuleType('lyra.ar')
conversion._EXPECTED_CONFIG = {'num_hidden_layers': 28, 'hidden_size': 2048}
conversion._GENERATOR_SOURCE_FILES = {}
def validate(config):
    if config['num_hidden_layers'] != 28 or config['hidden_size'] != 2048: raise ValueError('base check')
ar._validate_protocol_config = validate
lyra.conversion, lyra.ar = conversion, ar
sys.modules.update({'lyra': lyra, 'lyra.conversion': conversion, 'lyra.ar': ar})
import yue_ftw_runtime as ftw
ftw.apply()
assert conversion._EXPECTED_CONFIG['num_hidden_layers'] == 38
assert conversion.MODEL_REVISION == ftw.MODEL_REVISION
assert conversion._GENERATOR_SOURCE_FILES['model.safetensors'] == {'bytes': 9274907648, 'sha256': ftw.SOURCE_FILES['model.safetensors'][2]}
ar._validate_protocol_config({'num_hidden_layers': 38, 'hidden_size': 2048})
for bad in ({'num_hidden_layers': 28, 'hidden_size': 2048}, {'num_hidden_layers': 38, 'hidden_size': 1024}):
    try: ar._validate_protocol_config(bad)
    except ValueError: pass
    else: raise AssertionError(bad)
`)
})

test('the worker launches FTW v2 through its launcher and records the FTW engine and source', () => {
  python(String.raw`
import json, os, sys, tempfile, types
from pathlib import Path
root = Path(tempfile.mkdtemp())
for name in ('models', 'vae'): (root / name).mkdir()
(root / 'models/conversion.json').write_text('{}'); (root / 'models/ar-8bit.safetensors').write_bytes(b'x'); (root / 'vae/config.json').write_text('{}')
(root / 'ftw.json').write_text(json.dumps({'model': str(root / 'models'), 'vae': str(root / 'vae'), 'source': {'modelRepo': 'ftw'}}))
os.environ.update(ROADMUSIC_YUE_MLX_ROOT=str(root), ROADMUSIC_YUE_MLX_MANIFEST=str(root / 'ftw.json'), ROADMUSIC_YUE_MLX_VARIANT='ftw')
soundfile = types.ModuleType('soundfile'); soundfile.read = lambda _p, always_2d=False: ([[0.0, 0.0]], 48000)
soundfile.write = lambda path, _a, _r, subtype=None: Path(path).write_bytes(b'wav'); sys.modules['soundfile'] = soundfile
sys.path.insert(0, sys.argv[1])
import yue_mlx_worker as module
commands = []
class Fake:
    returncode = 0
    def __init__(self, command, **_):
        commands.append(command); out = Path(command[command.index('--output') + 1]); out.mkdir(parents=True)
        (out / 'audio.flac').write_bytes(b'f'); (out / 'score.abc').write_text('X:1')
        (out / 'result.json').write_text(json.dumps({'status': 'complete', 'audio_seconds': 1})); self.stderr = iter([])
    def wait(self): return 0
module.subprocess.Popen = Fake
module.emit = lambda **_: None
for mode, target in (('song', ['-m', 'lyra.cli']), ('plan', None)):
    out = Path(tempfile.mkdtemp())
    module.Worker().generate({'jobId': 'a', 'outDir': str(out), 'style': 's', 'lyrics': 'l', 'seed': 1, 'mode': mode})
    command = commands[-1]
    assert command[0] == sys.executable and command[1].endswith('yue_ftw_runtime.py'), command
    assert command[2:4] == target if target else command[2].endswith('yue_stages.py'), command
    meta = json.loads((out / 'meta.json').read_text())
    assert (meta['engineId'], meta['engine'], meta['source']) == ('yue-ftw', 'YuE2 FTW v2', {'modelRepo': 'ftw'}), meta
`)
})
