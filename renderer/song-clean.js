'use strict'
// "최종본만 남기고 정리": pick the final takes, see exactly what goes, then delete it.
// The main process decides what may go (electron/song-clean.js); this only shows it.

const CLEAN_KINDS = [['take', '다른 버전'], ['failed', '실패한 시도'], ['stages', '최종본의 작업 파일'], ['attempt', '쓰이지 않은 이전 시도'], ['temporary', '임시 파일'], ['backup', '지우는 버전의 이전 음원']]
const cleanSize = (bytes) => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)}GB` : bytes >= 1e6 ? `${Math.round(bytes / 1e6)}MB` : `${Math.ceil(bytes / 1e3)}KB`
const cleanState = { audio: null, button: null, plan: null, busy: false }

function cleanNode (tag, className, content, { raw = false } = {}) {
  const element = document.createElement(tag)
  if (className) element.className = className
  if (content != null) element.textContent = content
  if (raw) element.dataset.i18n = 'off' // song titles, projects and file names stay as they are
  return element
}

function stopCleanAudio () {
  if (cleanState.audio) { cleanState.audio.pause(); cleanState.audio.removeAttribute('src'); cleanState.audio.load() }
  if (cleanState.button) cleanState.button.textContent = '듣기'
  cleanState.audio = cleanState.button = null
}

function playCleanTake (song, button) {
  const again = cleanState.button === button
  stopCleanAudio()
  if (again) return
  if (miniPlayer.audio) miniPlayer.audio.pause()
  const audio = new Audio(song.audioUrl)
  Object.assign(cleanState, { audio, button })
  button.textContent = '멈춤'
  audio.onended = stopCleanAudio
  audio.play().catch(() => { if (cleanState.audio === audio) { stopCleanAudio(); cleanMessage('이 음원을 재생하지 못했습니다.') } })
}

function cleanMessage (message) {
  $('cleanMessage').textContent = message || ''
  $('cleanMessage').classList.toggle('hidden', !message)
}

const cleanPicks = () => [...$('cleanGroups').querySelectorAll('input:checked')].map((box) => box.value)

function showCleanPicks () {
  const count = cleanPicks().length
  $('cleanCheck').disabled = cleanState.busy || !count
  $('cleanCount').textContent = count ? `최종본 ${count}곡 선택` : '최종본을 고르면 지울 목록을 보여 줍니다.'
}

function cleanGroup (group) {
  const box = cleanNode('fieldset', 'clean-group')
  const legend = cleanNode('legend')
  legend.append(cleanNode('b', '', group.title || group.songs[0].title, { raw: true }), cleanNode('span', 'muted', `${group.count}개 버전 · ${cleanSize(group.bytes)}`))
  box.append(legend)
  for (const song of group.songs) {
    const row = cleanNode('div', 'clean-take'); const label = cleanNode('label'); const pick = cleanNode('input')
    pick.type = 'checkbox'; pick.value = song.dir; pick.onchange = showCleanPicks
    const name = cleanNode('span', 'clean-name')
    const facts = [song.project, song.createdAt ? String(song.createdAt).slice(0, 16).replace('T', ' ') : '', song.seconds ? clock(song.seconds) : '', cleanSize(song.bytes)].filter(Boolean).join(' · ')
    name.append(cleanNode('span', '', song.title, { raw: true }), cleanNode('small', 'muted', facts, { raw: true }))
    label.append(pick, name)
    const play = cleanNode('button', 'ghost small', '듣기')
    play.type = 'button'; play.setAttribute('aria-label', `${song.title} 듣기`); play.onclick = () => playCleanTake(song, play)
    row.append(label, play); box.append(row)
  }
  return box
}

async function showCleanChoices () {
  stopCleanAudio()
  cleanState.plan = null
  $('cleanPlan').classList.add('hidden')
  $('cleanChoose').classList.remove('hidden')
  $('cleanGroups').replaceChildren(cleanNode('p', 'muted', '여러 버전이 있는 곡을 찾는 중…'))
  cleanMessage('')
  showCleanPicks()
  const result = await window.yue.cleanPreview({}).catch((error) => ({ ok: false, message: error.message }))
  if (!result.ok) { $('cleanGroups').replaceChildren(); return cleanMessage(result.message) }
  // Nothing around an imported recording is ever deleted, so picking one would do nothing.
  const groups = result.takeGroups.filter((group) => !group.songs.every((song) => song.imported))
  const hidden = result.takeGroups.length - groups.length
  $('cleanGroups').replaceChildren(...groups.map(cleanGroup))
  if (!groups.length) $('cleanGroups').append(cleanNode('p', 'muted', '정리할 버전이나 작업 파일이 있는 곡이 없습니다.'))
  if (hidden) $('cleanGroups').append(cleanNode('p', 'muted tiny', `외부에서 가져온 음원만 있는 ${hidden}곡은 자동으로 지우지 않아 표시하지 않았습니다.`))
  showCleanPicks()
}

function cleanSection (title, rows) {
  const section = cleanNode('section', 'clean-section'); const list = cleanNode('ul')
  for (const [name, note] of rows) {
    const item = cleanNode('li')
    item.append(cleanNode('span', '', name, { raw: true }), cleanNode('small', 'muted', note)); list.append(item)
  }
  section.append(cleanNode('h2', '', title), list)
  return section
}

async function showCleanPlan () {
  const keep = cleanPicks()
  if (!keep.length || cleanState.busy) return
  stopCleanAudio()
  cleanMessage('')
  cleanState.busy = true; showCleanPicks()
  const plan = await window.yue.cleanPreview({ keep }).catch((error) => ({ ok: false, message: error.message }))
  cleanState.busy = false; showCleanPicks()
  if (!plan.ok) return cleanMessage(plan.message)
  cleanState.plan = plan
  const sections = [cleanSection('남기는 최종본', plan.keep.map((song) => [song.title, `남는 파일: 가사·곡 정보(meta.json), ${song.remains.filter((name) => name !== 'meta.json' && !name.startsWith('.')).join(', ')}`]))]
  for (const [kind, title] of CLEAN_KINDS) {
    const items = plan.items.filter((item) => item.kind === kind)
    if (items.length) sections.push(cleanSection(title, items.map((item) => [['take', 'failed'].includes(kind) ? item.title : `${item.title} / ${item.path.split(/[\\/]/).pop()}`, `${item.reason} · ${cleanSize(item.bytes)}`])))
  }
  if (plan.skipped.length) sections.push(cleanSection('지우지 않고 남기는 것', plan.skipped.map((item) => [item.title, item.reason])))
  $('cleanList').replaceChildren(...sections)
  $('cleanTotal').textContent = plan.items.length ? `${plan.items.length}개 항목을 지워 ${cleanSize(plan.bytes)}를 비웁니다.` : '지울 항목이 없습니다.'
  $('cleanRun').disabled = !plan.items.length
  $('cleanChoose').classList.add('hidden')
  $('cleanPlan').classList.remove('hidden')
  $('cleanList').scrollTop = 0
  $('cleanBack').focus()
}

async function runClean () {
  const { plan } = cleanState
  if (!plan || cleanState.busy) return
  if (!confirm(`${plan.items.length}개 항목을 영구 삭제할까요?\n휴지통으로 가지 않아 되돌릴 수 없습니다.\n최종본의 음원·가사·악보는 지우지 않습니다.`)) return
  cleanState.busy = true
  for (const id of ['cleanRun', 'cleanBack', 'cleanClose']) $(id).disabled = true
  $('cleanRun').textContent = '정리하는 중…'
  // A song that is playing holds its file open.
  for (const item of plan.items) if (['take', 'failed'].includes(item.kind)) releaseMini(item.path)
  const result = await window.yue.clean(plan.planId).catch((error) => ({ ok: false, message: error.message }))
  cleanState.busy = false
  cleanState.plan = null // a plan runs once
  for (const id of ['cleanBack', 'cleanClose']) $(id).disabled = false
  $('cleanRun').textContent = '영구 삭제'
  if (!result.ok) return cleanMessage(result.message)
  if (selected && result.removed.some((item) => item.path === selected.dir)) {
    selected = null
    $('player').classList.add('hidden')
  }
  $('cleanDialog').close()
  await refresh()
  if (result.skipped.length) showProblem(result.skipped.map((item) => `${item.path}\n${item.reason}`).join('\n\n'), null, `${cleanSize(result.freedBytes)}를 비웠고 ${result.skipped.length}개는 남겼습니다`)
  else toast(`${cleanSize(result.freedBytes)}를 비웠습니다. 최종본은 그대로 있습니다.`, 6000)
}

$('openClean').onclick = () => { $('cleanDialog').showModal(); showCleanChoices() }
$('cleanClose').onclick = () => $('cleanDialog').close()
$('cleanDialog').oncancel = (event) => { if (cleanState.busy) event.preventDefault() }
$('cleanDialog').onclose = stopCleanAudio
$('cleanCheck').onclick = showCleanPlan
$('cleanBack').onclick = showCleanChoices
$('cleanRun').onclick = runClean
