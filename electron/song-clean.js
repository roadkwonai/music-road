'use strict'

// Frees library space around the songs named final in `keep`, and only around those:
// with no final named nothing is ever deleted. buildPlan lists exactly what would go and
// why; executePlan deletes only what still looks as it did in that list. The recording,
// lyrics and score of a final are never deleted.

const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const AUDIO = /\.(?:wav|mp3|flac|m4a|aac|ogg|opus|wma|aiff?)$/i
const SCORE = /\.(?:abc|mid|midi|musicxml|mxl)$/i
const WORDS = /\.(?:lrc|srt|vtt|txt)$/i
const precious = name => AUDIO.test(name) || SCORE.test(name) || WORDS.test(name) || path.basename(name) === 'meta.json'
const STAMPED = /^\d{14}_/
const ATTEMPT = /^yue-mlx(?:-attempt-\d+)?$/
const STAGE_FILE = /^(?:yue-mlx.*\.resources\.jsonl?|(?:semantic|latent|noise|prefix|abc_tokens)\.npy|result\.json|plan(?:_manifest)?\.json)$/
const TEMPORARY = /^\..*\.(?:roadmusic-yue\.json|tmp)$/
// What song:replace and song:restore build beside a song before swapping it in.
const STAGING = /^\.(.+)\.(?:staging|restore)-[A-Za-z0-9]{6}$/

function fail (message) { throw Object.assign(new Error(message), { code: 'INVALID_ARGUMENT' }) }

const inside = (child, parent) => {
  const relative = path.relative(parent, child)
  return Boolean(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
}

// Bytes that deleting this really returns: a file with another hard link returns none.
// The signature covers every file, so the check before deleting sees any later change.
async function measure (target) {
  const stat = await fs.lstat(target)
  const files = stat.isDirectory()
    ? (await fs.readdir(target, { withFileTypes: true, recursive: true })).filter(entry => !entry.isDirectory()).map(entry => path.join(entry.parentPath || entry.path, entry.name)).sort()
    : [target]
  let bytes = 0; const hash = crypto.createHash('sha256')
  for (const file of files) {
    const item = await fs.lstat(file)
    if (item.nlink === 1) bytes += item.size
    hash.update(`${path.relative(target, file)}\0${item.size}\0${item.mtimeMs}\n`)
  }
  return { bytes, signature: hash.digest('hex') }
}

// Disk names may be decomposed Korean (NFD) while a typed one is composed.
const text = value => String(value || '').normalize('NFC')
const lyricLines = lyrics => new Set(text(lyrics).split('\n').filter(line => !/^\s*\[.*\]\s*$/.test(line)).map(line => line.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()).filter(Boolean))
// "01 - 노래 — 고음 +2" and "노래 (수정) B" are both takes of "노래".
const titleKey = title => text(title).replace(/^\s*\d+\s*[-.]\s*/, '').split(/\s+[—–-]\s+|\s*\(/)[0].replace(/\s+(?:[A-H]|\d{1,2})$/, '').trim()

// Why two songs count as takes of one song. 'rewritten' shares a title only: the lyrics
// say it may be a different song, so nothing is deleted on that ground.
function related (a, b) {
  if (a.lyrics && a.lyrics === b.lyrics) return 'same-lyrics'
  if (a.project !== b.project || !a.base || a.base !== b.base) return null
  if (!a.lyrics || !b.lyrics) return 'same-title'
  const shared = [...a.lines].filter(line => b.lines.has(line)).length
  return shared * 2 >= Math.min(a.lines.size, b.lines.size) ? 'edited-lyrics' : 'rewritten'
}
const TAKE = { 'same-lyrics': '가사 같음', 'edited-lyrics': '제목이 같고 가사 대부분 같음', 'same-title': '제목만 같음, 비교할 가사 없음' }
const isTake = reason => Boolean(TAKE[reason])

async function scanLibrary (root) {
  const songs = []
  for (const project of (await fs.readdir(root, { withFileTypes: true })).filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))) {
    const parent = path.join(root, project.name)
    for (const entry of await fs.readdir(parent, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue
      const dir = path.join(parent, entry.name)
      const entries = await fs.readdir(dir, { withFileTypes: true }); const names = entries.map(item => item.name)
      let meta = null
      try { meta = JSON.parse(await fs.readFile(path.join(dir, 'meta.json'), 'utf8')) } catch {}
      // A folder Road Music did not make is not ours to judge.
      if (!meta && !STAMPED.test(entry.name)) continue
      const title = meta && meta.title && meta.title !== 'song' ? meta.title : entry.name.replace(STAMPED, '')
      // An empty file or a link is not a recording that could be the only one left.
      const audio = []
      for (const item of entries) if (item.isFile() && !item.name.startsWith('.') && AUDIO.test(item.name) && (await fs.stat(path.join(dir, item.name))).size) audio.push(item.name)
      const lines = lyricLines(meta && meta.lyrics); const lyrics = [...lines].join('')
      songs.push({ dir, project: project.name, title, names, meta: meta || {}, readable: Boolean(meta), playable: audio.find(name => /\.(?:wav|mp3)$/i.test(name)) || audio[0], audio: audio.length > 0,
        // An unreadable meta.json may hide a finished song: report it, never delete it.
        unreadable: !meta && (audio.length > 0 || names.includes('meta.json') || names.includes('.meta-before-lyrics.json')),
        scoreOnly: Boolean(meta && meta.scoreOnly), imported: Boolean(meta && meta.imported),
        resumable: names.includes('semantic.npy') || names.includes('plan'),
        score: (await fs.readdir(dir, { recursive: true })).some(name => SCORE.test(name)),
        lines, lyrics: lyrics.length >= 10 ? lyrics : null, base: titleKey(title).toLowerCase() })
    }
  }
  return songs
}

async function sameContent (left, right) {
  const digest = async file => crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex')
  const [a, b] = await Promise.all([fs.stat(left), fs.stat(right)])
  return a.size === b.size && await digest(left) === await digest(right)
}

// True when every recording, score and lyric file inside a work folder is also a file of
// the song itself, so the folder holds nothing of the song that would be lost with it.
async function duplicated (song, folder) {
  for (const name of (await fs.readdir(folder, { recursive: true })).filter(item => AUDIO.test(item) || SCORE.test(item) || WORDS.test(item))) {
    const own = song.names.filter(item => path.extname(item).toLowerCase() === path.extname(name).toLowerCase())
    let copied = false
    for (const item of own) if ((await fs.lstat(path.join(song.dir, item))).isFile() && await sameContent(path.join(folder, name), path.join(song.dir, item))) copied = true
    if (!copied) return false
  }
  return true
}

async function buildPlan ({ songsDir, project = null, keep = [] }) {
  const root = await fs.realpath(songsDir)
  const library = await scanLibrary(root)
  const scope = library.filter(song => project === null || text(song.project) === text(project))
  if (project !== null && !scope.length) fail(`프로젝트에서 곡을 찾지 못했습니다: ${project}`)
  const kept = []
  for (const dir of keep) {
    const real = await fs.realpath(dir).catch(() => null)
    const song = library.find(item => item.dir === real) || fail(`곡 보관함에서 이 곡을 찾지 못했습니다: ${dir}`)
    if (!song.audio) fail(`음원이 없는 곡은 최종본으로 남길 수 없습니다: ${dir}`)
    if (!song.readable) fail(`곡 정보(가사)를 읽을 수 없는 곡은 최종본으로 정리할 수 없습니다: ${dir}`)
    kept.push(song)
  }

  const items = []; const skipped = []; const gone = new Set()
  const add = async (kind, reason, target, song, extra) => items.push({ kind, reason, path: target, title: song.title, project: song.project, ...await measure(target), ...extra })
  const spare = (target, title, reason) => skipped.push({ path: target, title, reason })
  const finals = scope.filter(song => kept.includes(song))

  // Other takes of a final, recorded or failed.
  for (const song of scope) {
    if (kept.includes(song)) continue
    const same = kept.filter(item => isTake(related(item, song)))
    if (!same.length) {
      if (kept.some(item => related(item, song) === 'rewritten')) spare(song.dir, song.title, '최종본과 제목은 같지만 가사가 달라 별개의 곡으로 보고 남깁니다.')
    } else if (song.imported) spare(song.dir, song.title, '외부에서 가져온 음원이라 남깁니다.')
    else if (song.unreadable) spare(song.dir, song.title, '곡 정보를 읽을 수 없어 남깁니다.')
    else if (song.scoreOnly) spare(song.dir, song.title, '악보만 만든 초안이라 남깁니다.')
    // A final brought in from outside may owe its score or lyrics to this very take.
    else if (song.score && same.every(item => item.imported && !item.score)) spare(song.dir, song.title, '최종본에 악보가 없어 악보가 있는 이 버전을 남깁니다.')
    else if (song.lyrics && same.every(item => item.imported && !item.lyrics)) spare(song.dir, song.title, '최종본에 가사가 없어 가사가 있는 이 버전을 남깁니다.')
    else {
      const why = `최종본 「${same[0].title}」의 ${song.audio ? '다른 버전' : `실패한 시도${song.resumable ? ', 이어서 만들 수 있는 단계가 남아 있음' : ''}`} (${TAKE[related(same[0], song)]})`
      await add(song.audio ? 'take' : 'failed', why, song.dir, song)
      gone.add(song)
    }
  }

  // Work files inside a final.
  for (const song of finals) {
    const adopted = typeof song.meta.attempt === 'string' ? path.basename(song.meta.attempt) : 'yue-mlx'
    for (const name of song.names) {
      const target = path.join(song.dir, name)
      if (TEMPORARY.test(name)) await add('temporary', '작업 중 남은 임시 파일', target, song)
      else if (ATTEMPT.test(name) && name !== adopted && song.names.some(item => SCORE.test(item))) await add('attempt', '최종본에 쓰이지 않은 이전 시도', target, song)
      else if (ATTEMPT.test(name) || STAGE_FILE.test(name) || name === 'plan') {
        if ((await fs.lstat(target)).isDirectory() && !await duplicated(song, target)) spare(target, song.title, '곡 폴더에 같은 음원·악보·가사가 없어 작업 자료를 남깁니다.')
        else await add('stages', '최종본을 만들 때 쓴 작업 자료', target, song)
      }
    }
  }

  // What song:replace left beside these songs.
  for (const name of new Set([...finals, ...gone].map(song => song.project))) {
    const parent = path.join(root, name); const backups = path.join(parent, '.roadmusic-backups')
    const owner = folder => [...finals, ...gone].find(song => song.project === name && text(path.basename(song.dir)) === text(folder))
    for (const entry of await fs.readdir(backups).catch(() => [])) {
      const manifest = await fs.readFile(path.join(backups, entry, '.roadmusic-backup.json'), 'utf8').then(JSON.parse).catch(() => null)
      const song = manifest && owner(manifest.targetFolder || path.basename(String(manifest.targetDir || '')))
      // The earlier version of a final may hold its original recording and its only score.
      if (song && gone.has(song)) await add('backup', '함께 지우는 버전의 이전 음원', path.join(backups, entry), song, { after: song.dir })
      else if (song) spare(path.join(backups, entry), song.title, '최종본으로 교체되기 전 원본이라 남깁니다.')
    }
    for (const entry of await fs.readdir(parent)) {
      const song = STAGING.test(entry) && owner(STAGING.exec(entry)[1])
      if (song) await add('temporary', '중단된 음원 교체가 남긴 임시 폴더', path.join(parent, entry), song)
    }
  }

  // Songs with something to clean but no final named: shown so the owner can choose, never deleted.
  const takeGroups = []; const open = scope.filter(song => song.audio && !gone.has(song) && !kept.includes(song))
  while (open.length) {
    const group = [open.shift()]
    for (let index = 0; index < group.length; index++) {
      for (let other = open.length - 1; other >= 0; other--) if (isTake(related(group[index], open[other]))) group.push(...open.splice(other, 1))
    }
    // One recording is worth showing only when naming it final would free something.
    const only = group.length < 2 && group[0]
    if (only && (only.imported || !only.names.some(name => ATTEMPT.test(name) || STAGE_FILE.test(name) || TEMPORARY.test(name) || name === 'plan') && !scope.some(song => !song.audio && !song.scoreOnly && isTake(related(only, song))))) continue
    const songs = []
    for (const song of group) songs.push({ dir: song.dir, title: song.title, project: song.project, createdAt: song.meta.createdAt || null, engine: song.meta.engineId || null, seconds: song.meta.seconds || null, audioUrl: pathToFileURL(path.join(song.dir, song.playable)).href, imported: song.imported, bytes: (await measure(song.dir)).bytes })
    songs.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    takeGroups.push({ title: titleKey(group[0].title), count: songs.length, bytes: songs.reduce((sum, song) => sum + song.bytes, 0), songs })
  }
  takeGroups.sort((a, b) => b.bytes - a.bytes)

  const byKind = {}
  for (const item of items) {
    const total = byKind[item.kind] || (byKind[item.kind] = { count: 0, bytes: 0 })
    total.count += 1; total.bytes += item.bytes
  }
  const shown = []
  for (const song of kept) shown.push({ dir: song.dir, title: song.title, remains: song.names.filter(name => !items.some(item => item.path === path.join(song.dir, name))), signature: (await measure(song.dir)).signature })
  return { planId: kept.length ? crypto.randomBytes(16).toString('hex') : null, root, keep: shown, items, byKind,
    bytes: items.reduce((sum, item) => sum + item.bytes, 0), skipped, takeGroups }
}

async function executePlan (plan, { onSongRemoved = async () => {} } = {}) {
  // Everything else goes because these stay, so nothing goes once one of them has changed.
  for (const final of plan.keep) {
    const now = await measure(final.dir).catch(() => null)
    if (!now || now.signature !== final.signature) throw Object.assign(new Error(`미리보기 뒤에 최종본 「${final.title}」이 바뀌거나 사라져 아무것도 지우지 않았습니다. 다시 미리보기해 주세요.`), { code: 'PLAN_EXPIRED' })
  }
  const removed = []; const skipped = []
  for (const item of plan.items) {
    try {
      // Last line of defence, whatever the plan says.
      if (plan.keep.some(final => item.path === final.dir || inside(final.dir, item.path) || (path.dirname(item.path) === final.dir && precious(item.path)))) { skipped.push({ path: item.path, reason: '최종본의 음원·가사·악보라서 지우지 않았습니다.' }); continue }
      if (item.after && await fs.lstat(item.after).catch(() => null)) { skipped.push({ path: item.path, reason: '이 음원의 곡이 남아 있어 지우지 않았습니다.' }); continue }
      const stat = await fs.lstat(item.path).catch(() => null)
      if (!stat) { skipped.push({ path: item.path, reason: '이미 없습니다.' }); continue }
      const real = await fs.realpath(item.path)
      if (stat.isSymbolicLink() || !inside(real, plan.root)) { skipped.push({ path: item.path, reason: '보관함 밖을 가리켜 지우지 않았습니다.' }); continue }
      if ((await measure(item.path)).signature !== item.signature) { skipped.push({ path: item.path, reason: '미리보기 뒤에 바뀌어 지우지 않았습니다.' }); continue }
      await fs.rm(item.path, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
      removed.push({ kind: item.kind, path: item.path, title: item.title, bytes: item.bytes })
      if (['failed', 'take'].includes(item.kind)) await onSongRemoved(item.path)
    } catch (error) {
      skipped.push({ path: item.path, reason: `지우지 못했습니다: ${error.message}` })
    }
  }
  return { removed, skipped, freedBytes: removed.reduce((sum, item) => sum + item.bytes, 0) }
}

module.exports = { buildPlan, executePlan, titleKey }
