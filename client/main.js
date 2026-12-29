import { Local, Online } from './net.js'
import { createScene, presets } from './scene.js'
import {
  levels,
  sound,
  quiet,
  mix,
  resetSound,
  unlock,
  prepareMusic,
  soundtrack,
  fanfare,
} from './audio.js'
import { best, record, summary, modes, medal, clockTime, split, limits } from './records.js'
import { sudden as isSudden, raceOrder, raceDistance } from './rules.js'
import { active, expires, powerKinds, durations } from './powers.js'
import { DEATH, difficulties, levelOf } from './course.js'
import { character, runners, runnerId, SEAT_COLORS } from './roster.js'
import { IntentBuffer, drag } from './input.js'
import {
  $,
  ordinal,
  pad,
  read,
  save,
  label,
  reason,
  pop,
  notice,
  button,
  sheet,
  dismiss,
  seats,
  timeline,
  celebrate,
} from './interface.js'

import { intro, canSteer } from './intro.js'
import { account, preview, setupLocker, balance, inspect, outfitName } from './locker.js'
import { cleanName, rewards } from './profile.js'
let capacity = 4,
  fillBots = false,
  receipt,
  lastCoins = 0,
  roundSeat = 0
const identityPacket = () => ({
  runnerId: choice,
  name: account.data.name,
  gear: account.data.gear,
  equippedEmote: account.data.equippedEmote,
})
const playerName = (p) => cleanName(p.name, character(p.runnerId).name)
function syncIdentity() {
  if (room) client.send({ type: 'choose', ...identityPacket() })
  identity()
  dock()
  balance()
}
const transition = {}
const params = new URLSearchParams(location.search)
const configured = document.querySelector('meta[name=room-server]')?.content
function roomEndpoint(value) {
  if (!value) return
  try {
    const url = new URL(value)
    if (!['ws:', 'wss:', 'http:', 'https:'].includes(url.protocol) || url.username || url.password)
      return
    if (location.protocol === 'https:' && !['https:', 'wss:'].includes(url.protocol)) return
    if (location.protocol === 'file:' || url.host === location.host || value === configured)
      return url.href
  } catch {}
}
const endpoint = roomEndpoint(params.get('server')) || roomEndpoint(configured)
const hosted = location.protocol !== 'file:' || !!endpoint
const opts = {
  music: true,
  sfx: true,
  ambience: true,
  haptics: true,
  reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
  blur: true,
  fps: false,
}
for (const k of Object.keys(opts)) opts[k] = read('kr.' + k, opts[k] ? 'on' : 'off') === 'on'
// Respect players who silenced the whole game before the music update.
if (!opts.sfx && !opts.ambience && read('kr.music', null) === null) opts.music = false
const volume = {
  music: Number(read('kr.musicVolume', 62)),
  sfx: Number(read('kr.sfxVolume', 90)),
}
for (const k of Object.keys(volume))
  if (!Number.isFinite(volume[k]) || volume[k] < 1 || volume[k] > 100) volume[k] = 75
let muted = read('kr.muted', 'off') === 'on'
let choice = runnerId(read('runnerId')),
  quality = presets.indexOf(read('kr.graphics'))
const ghostLevels = ['On', 'Subtle', 'Off']
let ghostLevel = read('kr.rivalGhosts', 'On')
if (!ghostLevels.includes(ghostLevel)) ghostLevel = 'On'
if (quality < 0)
  quality = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1 ? 1 : 2
let world,
  client,
  room,
  mode = 'home',
  vote = false,
  loading = true,
  joining = false,
  manualRoom = false
let turnAt = -5000,
  frame,
  watch,
  prior,
  prevTick,
  previousFree,
  toastUntil,
  paused = false,
  liveBoard = false
let ending = 0,
  fallAt = 0,
  meterStart = 0,
  frames = 0,
  touch,
  clicks = 0,
  lostInterval
let selected = 'classic',
  difficulty = levelOf(read('kr.difficulty')),
  hornAt = -1
const competitive = (id) => id === 'classic' || id === 'rush'
let first = read('kr.trained') !== 'yes'
const buffer = new IntentBuffer(),
  layout = { x: 0, y: 0, height: 0 }
const pulses = { dodge: 9, hit: [24, 32, 34], warning: [20, 35, 28, 64, 51], capture: [82, 44, 105] }
function vibrate(key) {
  if (opts.haptics && navigator.vibrate) navigator.vibrate(pulses[key])
}
function closeAudio() {
  const audible = !muted && (opts.music || opts.sfx || opts.ambience)
  levels(
    !muted && opts.sfx ? volume.sfx / 100 : 0,
    !muted && opts.ambience,
    !muted && opts.music ? volume.music / 100 : 0,
  )
  $('mute')
    .querySelector('use')
    .setAttribute('href', audible ? '#sound' : '#silent')
  $('mute').setAttribute('aria-label', audible ? 'Mute audio' : 'Enable audio')
  $('fps').hidden = !opts.fps
  label('qualityLabel', ['60', 'BAL', 'ULTRA'][quality])
}
function toggle(k) {
  opts[k] = !opts[k]
  save('kr.' + k, opts[k] ? 'on' : 'off')
  closeAudio()
}
closeAudio()
$('mute').onclick = () => {
  const any = opts.music || opts.sfx || opts.ambience
  muted = any && !muted
  if (!any) for (const k of ['music', 'sfx', 'ambience']) toggle(k)
  save('kr.muted', muted ? 'on' : 'off')
  closeAudio()
  notice(muted ? 'Audio muted' : 'Audio on')
}
function mixer() {
  const group = document.createElement('div')
  group.id = 'mixer'
  $('panel').append(group)
  const redraw = () => {
    for (const key of ['music', 'sfx']) {
      const on = opts[key] && !muted
      const b = $(key + 'Toggle')
      b.setAttribute('aria-checked', on)
      b.querySelector('b').textContent = on ? 'ON' : 'OFF'
      $(key + 'Volume').value = on ? volume[key] : 0
      $(key + 'Value').textContent = (on ? volume[key] : 0) + '%'
    }
    closeAudio()
  }
  for (const k of ['music', 'sfx']) {
    const title = k === 'sfx' ? 'SFX' : 'Music'
    const row = document.createElement('div')
    group.append(row)
    const set = (value) => {
      if (value > 0) {
        muted = false
        save('kr.muted', 'off')
        volume[k] = value
        save('kr.' + k + 'Volume', value)
      }
      opts[k] = value > 0
      save('kr.' + k, opts[k] ? 'on' : 'off')
      redraw()
    }
    const b = button('', () => set(muted || !opts[k] ? volume[k] : 0), 'toggle', row)
    b.id = k + 'Toggle'
    b.setAttribute('role', 'switch')
    b.innerHTML = title + ' <b></b>'
    const range = document.createElement('input')
    range.type = 'range'
    range.id = k + 'Volume'
    range.setAttribute('aria-label', title + ' volume')
    range.oninput = () => set(range.valueAsNumber)
    const amount = document.createElement('output')
    amount.id = k + 'Value'
    amount.htmlFor.add(range.id)
    row.append(range, amount)
  }
  redraw()
}
function graphics(quick) {
  const g = document.createElement('div')
  g.className = 'seg'
  $('panel').append(g)
  for (let i = 2; i >= 0; i--)
    button(
      presets[i],
      () => {
        quality = i
        save('kr.graphics', presets[i])
        world.setQuality(i)
        updateBlur()
        closeAudio()
        for (const el of g.children)
          el.className = el.textContent === presets[i] ? (quick ? 'primary' : 'active') : ''
      },
      quality === i ? (quick ? 'primary' : 'active') : '',
      g,
    )
}
function updateBlur() {
  const control = document.getElementById('motionBlur')
  if (!control) return
  const locked = opts.reduce || quality === 0
  const active = !locked && opts.blur
  control.disabled = locked
  control.setAttribute('aria-checked', active)
  control.querySelector('b').textContent = active ? 'ON' : 'OFF'
}
function settings(quick = false) {
  touch = null
  buffer.reset()
  const inGame = mode === 'game'
  if (inGame) soundtrack('duck')
  if (inGame && client.mode !== 'room' && !paused) {
    paused = true
    client.pause()
    quiet()
  }
  sheet(
    quick ? 'Graphics' : inGame ? (paused ? 'Paused' : 'Live match') : 'Settings',
    inGame && !paused ? '<p>Online play continues while this sheet is open.</p>' : '',
  )
  graphics(quick)
  const rivals = document.createElement('div')
  rivals.id = 'rivalGhosts'
  rivals.setAttribute('role', 'group')
  rivals.setAttribute('aria-label', 'Rival ghosts')
  rivals.innerHTML = '<strong>Rival ghosts</strong>'
  $('panel').append(rivals)
  for (const level of ghostLevels) {
    const b = button(
      level,
      () => {
        ghostLevel = level
        save('kr.rivalGhosts', level)
        for (const option of rivals.querySelectorAll('button'))
          option.setAttribute('aria-pressed', option === b)
      },
      '',
      rivals,
    )
    b.setAttribute('aria-pressed', level === ghostLevel)
  }
  if (!quick) mixer()
  const preferences = document.createElement('div')
  preferences.id = 'preferences'
  $('panel').append(preferences)
  function setting(k, name) {
    const redraw = () => {
      b.innerHTML = name + '<b>' + (opts[k] ? 'ON' : 'OFF') + '</b>'
      b.setAttribute('aria-checked', opts[k])
    }
    const b = button(
      '',
      () => {
        toggle(k)
        redraw()
        updateBlur()
      },
      'toggle',
      preferences,
    )
    b.setAttribute('role', 'switch')
    if (k === 'blur') b.id = 'motionBlur'
    redraw()
  }
  setting('blur', 'Speed blur')
  updateBlur()
  if (quick) {
    const b = button('Live FPS · ' + (opts.fps ? 'On' : 'Off'), () => {
      toggle('fps')
      b.textContent = 'Live FPS · ' + (opts.fps ? 'On' : 'Off')
    })
  } else {
    setting('ambience', 'Ambience')
    setting('haptics', 'Haptics')
    setting('fps', 'Show FPS')
    setting('reduce', 'Reduced screen shake & motion')
    const v = button('Signal vote (35s) · ' + (vote ? 'On' : 'Off'), () => {
      changeVote()
      v.textContent = 'Signal vote (35s) · ' + (vote ? 'On' : 'Off')
    })
    v.disabled = inGame || selected !== 'classic' || !canVote()
  }
  if (!inGame) {
    button('Done', dismiss, 'back')
    return
  }
  button('Resume', resume, 'primary')
  const local = client.mode !== 'room'
  const actions = document.createElement('div')
  actions.className = 'pair'
  $('panel').append(actions)
  if (local) button('Restart', () => localStart(client.mode), '', actions)
  button(local ? 'Leave match' : 'Leave room', () => home(false), 'back', actions)
}
function resume() {
  dismiss()
  liveBoard = false
  if (paused) {
    client.resume()
    paused = false
    meterStart = 0
  }
}
$('graphics').onclick = () => settings(true)
$('settingsBtn').onclick = () => settings()
$('pauseBtn').onclick = () => settings()
$('help').onclick = () =>
  sheet(
    'How to play',
    '<p>Swipe sideways to dodge trains and trolleys. Swipe up to jump crates and gaps. Swipe down to dive or slide under a beam. Ride ramps to collect coins on the roof.</p><p>Each runner sees different obstacles. You can pass through ghosts. A red name means the patrol is close.</p><p>In Knockout, two hits within 8 seconds mean capture. After 80 seconds one hit is fatal. The last runner standing wins.</p><p>At the 35s vote, go left for jumps, right for slides or stay in the center to abstain.</p><p>Stack powers and refresh them with repeat pickups. Surge smashes obstacles for 5s. Spring Kicks and Magnet last 8s. Shield blocks one hit for up to 12s. Surge protects it.</p><p>Keyboard · Arrows or WASD and Space</p>',
    [['Got it', dismiss, 'primary']],
  )
function measure() {
  const box = $('modelArea').getBoundingClientRect()
  layout.x = box.left + box.width * 0.5
  layout.y = box.top + box.height * 0.5
  layout.height = box.height
  layout.width = box.width
}
new ResizeObserver(measure).observe($('modelArea'))
function identity() {
  const p = character(choice)
  $('identity').style.setProperty('--accent', p.swatch)
  $('identity').style.setProperty('--trail', '#' + p.accent.toString(16).padStart(6, '0'))
  label('runnerName', account.data.name || p.name)
  $('runnerName').classList.toggle('long', account.data.name.length > 8)
  label('detail', outfitName(account.data.gear) || p.detail)
  $('dots').innerHTML = runners
    .map((r) => '<i class="' + (r === p ? 'selected' : '') + '"></i>')
    .join('')
}
function choose(dir) {
  if (mode !== 'home' || !$('overlay').hidden || room?.seats[client.index]?.ready) return
  const i = runners.indexOf(character(choice))
  choice = runners[(i + dir + runners.length) % runners.length].id
  save('runnerId', choice)
  turnAt = performance.now()
  sound('switch', dir)
  if (room) client.send({ type: 'choose', ...identityPacket() })
  identity()
  dock()
  pop($('identity'))
}
$('prev').onclick = () => choose(-1)
$('nextRunner').onclick = () => choose(1)
function canVote() {
  return !room || (!room.seats[client.index]?.ready && room.hostIndex === client.index)
}
function changeVote() {
  if (!canVote()) return
  vote = !vote
  if (room) client.send({ type: 'vote', enabled: vote })
  dock()
}
$('vote').onclick = changeVote
function friendCount() {
  return room?.seats.filter(Boolean).length || 0
}
function readyCount() {
  return room?.seats.filter((s) => s?.ready).length || 0
}
const icons = {
  classic: 'M4 3h16v5c0 5-3 8-8 8S4 13 4 8ZM12 16v5m-5 0h10M8 7l4 5 4-5',
  free: 'M12 12C5 1-2 10 3 15c4 4 7-1 9-3 7-11 14-2 9 3-4 4-7-1-9-3Z',
  trial: 'M12 5a8 8 0 1 0 .01 0M9 2h6m-3 0v3m6 1 2-2m-8 9 4-4',
  rush: 'M14 2 4 14h7l-1 8 10-13h-7Z',
  solo: 'M4 21V3m0 1c6-5 9 5 16 0v10c-7 5-10-5-16 0',
  standard: 'M3 18h4v-5H3Zm7 0h4v-9h-4Zm7 0h4V5h-4Z',
}
const names = {
  classic: 'Knockout',
  free: 'Free Run',
  trial: 'Time Trials',
  rush: 'Death Rush',
  solo: 'Practice',
}
function picker(level) {
  sheet(level ? 'Difficulty' : 'Game mode')
  const entries = level ? difficulties : Object.keys(modes)
  entries.forEach((id, i) => {
    const active = id === (level ? difficulty : selected)
    const title = level ? id : modes[id][0]
    const detail = level
      ? [
          'Room to react · 14 m/s start',
          'Faster lines and sharper rivals · 16 m/s',
          'Tight gaps and expert rivals · 18 m/s',
        ][i]
      : modes[id][1]
    const b = button(
      '',
      () => configure(level ? selected : id, level ? id : difficulty),
      'choice' + (active ? ' selected' : ''),
    )
    b.id = 'pick-' + id
    b.setAttribute('aria-pressed', String(active))
    b.innerHTML =
      '<svg viewBox="0 0 24 24"><path d="' +
      (icons[id] || icons.standard) +
      '"/></svg><strong>' +
      title +
      '</strong><small>' +
      detail +
      '</small>' +
      (active ? '<svg class="tick" viewBox="0 0 24 24"><path d="M4 13l5 5L20 6"/></svg>' : '')
    const pb = best(level ? selected : id, level ? id : difficulty)
    if (pb) b.querySelector('small').textContent += ' · ' + summary(level ? selected : id, pb)
    if (!level && competitive(id) && room && !canVote() && !active) b.disabled = true
  })
  button('Back', dismiss, 'back')
}
function configure(id, level, confirmed = false) {
  if (room && competitive(id) && !canVote()) {
    dismiss()
    dock()
    notice('Only the host can change room settings.')
    return
  }
  if (selected === id && difficulty === level) {
    dismiss()
    return
  }
  if (room && !competitive(id) && friendCount() > 1 && !confirmed) {
    sheet('Leave this room?', '<p>' + modes[id][0] + ' is a single-player mode.</p>', [
      ['Leave and switch', () => configure(id, level, true), 'primary'],
      ['Back', dismiss],
    ])
    return
  }
  dismiss()
  if (!competitive(id) && (joining || room)) disconnect()
  selected = id
  difficulty = level
  save('kr.difficulty', level)
  if (room && canVote()) client.send({ type: 'configure', mode: id, difficulty: level })
  else if (hosted && competitive(id) && !room && !joining) connect({ type: 'create', vote }, false)
  dock()
  measure()
}
$('modePicker').onclick = () => picker(false)
$('difficulty').onclick = () => picker(true)
function dock() {
  const bots = !manualRoom && friendCount() <= 1
  const isReady = room?.seats[client.index]?.ready || false
  label(
    'connection',
    room ? 'ONLINE · ' + (endpoint ? 'ROOM' : 'LAN') : joining ? 'CONNECTING' : 'OFFLINE BOTS',
  )
  $('connection').style.setProperty('--state', room ? 'var(--mint)' : 'var(--gold)')
  label(
    'codeLabel',
    room ? (manualRoom ? 'Room code' : 'Invite friends') : hosted ? 'Private room' : 'Local match',
  )
  label(
    'code',
    room?.code || (hosted ? 'CREATE +' : capacity - 1 + ' BOT' + (capacity === 2 ? '' : 'S')),
  )
  label('capacityLabel', capacity + 'P room')
  $('share').querySelector('svg').style.display = room ? '' : 'none'
  $('seats').setAttribute('aria-label', 'Runner seats')
  const members = seats(
    room,
    client?.index || 0,
    choice,
    bots,
    capacity,
    account.data.name,
    (index, id, s) => {
      if (index === (client?.index || 0))
        return isReady ? notice('Undo ready to edit your name.') : $('editName').click()
      if (!id) return $('share').click()
      inspect(id, s)
    },
  )
  $('editName').disabled = $('store').disabled = isReady
  $('prev').disabled = $('nextRunner').disabled = isReady
  $('vote').disabled = !canVote()
  $('vote').setAttribute('aria-checked', String(vote))
  $('help').hidden = !!(room && manualRoom)
  $('leave').hidden = !room || !manualRoom
  $('bot').classList.toggle('waiting', isReady)
  label(
    'cta',
    isReady
      ? 'Waiting for players (' + readyCount() + '/' + (fillBots ? friendCount() : capacity) + ') · Undo'
      : bots
        ? 'Start bot match'
        : room?.hostIndex === client?.index
          ? 'Ready · Start match'
          : 'Ready',
  )
  $('bot').disabled = loading || (!room && manualRoom)
  const multi = competitive(selected)
  layout.members = multi ? members : []
  $('home').classList.toggle('crew', layout.members.length > 1)
  $('modePicker').disabled = isReady || joining
  $('difficulty').disabled = !canVote() || joining
  label('modeName', names[selected])
  label('tier', difficulty)
  $('modePicker').setAttribute('aria-label', 'Game mode, ' + modes[selected][0])
  $('difficulty').setAttribute('aria-label', 'Difficulty, ' + difficulty)
  $('roomLine').hidden = $('seats').hidden = !multi
  $('brief').hidden = multi
  $('vote').hidden = selected !== 'classic'
  $('solo').hidden = manualRoom || selected === 'solo'
  $('solo').disabled = isReady
  if (!multi) {
    label('personal', summary(selected, best(selected, difficulty)))
    label(
      'tip',
      modes[selected][1] +
        (selected === 'trial' ? ' Gold under ' + clockTime(limits[difficulty][0]) + '.' : ''),
    )
    label('cta', 'Start ' + names[selected])
    label('connection', 'SOLO · LOCAL')
  } else if (selected === 'rush' && bots)
    label('cta', 'Start rush · ' + (capacity - 1) + (capacity === 2 ? ' rival' : ' rivals'))
}
function lostStop() {
  clearInterval(lostInterval)
  $('lost').hidden = true
}
function disconnect() {
  client?.close()
  client = room = null
  lostStop()
  joining = manualRoom = false
}
function resetHome() {
  soundtrack('home')
  $('home').inert = false
  $('home').style.opacity = ''
  $('home').style.transform = ''
  $('hud').style.removeProperty('--reveal')
  mode = 'home'
  paused = liveBoard = false
  quiet()
  dismiss()
  document.body.className = ''
  $('home').hidden = false
  $('hud').hidden = true
  $('impact').style.opacity = $('speedLines').style.opacity = 0
  identity()
  dock()
  measure()
}
function home(keep = false) {
  if (!keep || client?.mode !== 'room') disconnect()
  resetHome()
}
function joinSheet(code = '', error = '') {
  if (!hosted) error = 'Room server offline. Use the hosted game link to join friends.'
  sheet(
    'Private room',
    '<div class="pair"><input aria-label="Room code" id="join" placeholder="ROOM CODE" autocapitalize="characters" autocomplete="off" maxlength="6"><button id="paste">Paste</button></div><div id="error" role="alert"></div>',
  )
  const field = $('join')
  const sanitize = (v) =>
    (field.value = v
      .toUpperCase()
      .replace(/[^A-Z2-9]/g, '')
      .slice(0, 6))
  sanitize(code)
  label('error', error)
  field.oninput = () => {
    sanitize(field.value)
    label('error', '')
  }
  $('paste').onclick = async () => {
    try {
      sanitize((await navigator.clipboard.readText()).trim())
    } catch {
      field.focus()
      label('error', 'Long press the code field to paste.')
    }
  }
  const submit = () => {
    if (field.value.length !== 6) {
      label('error', 'Enter a six-character room code.')
      return
    }
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(field.value)) return label('error', 'Code not found.')
    connect({ type: 'join', code: field.value }, true)
  }
  field.onkeydown = (e) => {
    if (e.key === 'Enter' && hosted) submit()
  }
  if (hosted) {
    button('Join room', submit, 'primary')
    if (!room) button('Create room', () => connect({ type: 'create', vote }, true))
  }
  if (error || !hosted)
    button(
      'Play with bots',
      () => localStart(selected === 'rush' ? 'rush' : 'bot'),
      hosted ? '' : 'primary',
    )
  button('Back', dismiss, 'back')
}
function connect(request, explicit) {
  disconnect()
  manualRoom = explicit
  joining = true
  dock()
  const want = request.code || ''
  if (explicit)
    sheet('Connecting', '<p>Reserving your seat…</p>', [['Cancel', () => home(false), 'back']])
  const connection = new Online(
    endpoint,
    { ...request, ...identityPacket(), mode: selected, difficulty, capacity, fillBots },
    (m) => {
      if (m.type === 'error') {
        const active = mode === 'game' || mode === 'result'
        disconnect()
        if (active) {
          resetHome()
          sheet(
            'Connection lost',
            '<p>Your seat could not be restored within the reconnect window. A disconnected runner forfeits after five seconds.</p>',
            [['Lobby', dismiss, 'primary']],
          )
        } else if (explicit)
          joinSheet(want, m.message.startsWith('Room not') ? 'Code not found.' : m.message)
        else notice('Room server offline · Bots available')
        dock()
        return
      }
      if (m.type === 'lost') {
        touch = null
        buffer.reset()
        const deadline = Date.now() + 5000
        const update = () =>
          label(
            'lost',
            'RECONNECTING… ' + pad(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))) + 's',
          )
        lostStop()
        $('lost').hidden = false
        update()
        lostInterval = setInterval(update, 160)
      }
      if (m.type === 'seat') {
        lostStop()
        if (joining && explicit) dismiss()
        joining = false
      }
      if (m.type === 'cancel') {
        resetHome()
        notice('Countdown cancelled. Ready up again.')
      }
      if (m.type === 'room') {
        room = m
        capacity = m.capacity || m.seats.length
        fillBots = !!m.fillBots
        selected = m.mode || 'classic'
        difficulty = levelOf(m.difficulty)
        vote = room.vote
        if (friendCount() > 1) manualRoom = true
        if (mode === 'home') dock()
        if (mode === 'result') rematchLabel()
      }
      if (m.type === 'start') start()
    },
  )
  client = connection
}
$('share').onclick = async () => {
  if (!room) {
    joinSheet()
    return
  }
  manualRoom = true
  dock()
  const code = room.code
  const url = new URL(location.href)
  url.searchParams.set('room', code)
  try {
    if (navigator.share && location.protocol !== 'file:') {
      await navigator.share({ title: 'KITE RAIL', text: 'Join KITE RAIL · ' + code, url: url.href })
      return
    }
    await navigator.clipboard.writeText(code)
    notice('Room code copied')
  } catch (e) {
    if (e.name === 'AbortError') return
    const field = document.createElement('textarea')
    field.value = code
    document.body.append(field)
    field.select()
    let copied = false
    try {
      copied = document.execCommand('copy')
    } catch {}
    field.remove()
    if (copied) notice('Room code copied')
    else
      sheet('Copy room code', '<input readonly value="' + code + '" aria-label="Room code">', [
        ['Done', dismiss],
      ])
  }
}
$('joinBtn').onclick = () => joinSheet()
$('private').onclick = () => {
  let size = capacity,
    fill = fillBots
  const hostControls = canVote()
  const host = () => {
    if (!hostControls) return dismiss()
    if (size < friendCount()) return notice('Choose enough seats for everyone.')
    capacity = size
    fillBots = fill
    if (!hosted) {
      dismiss()
      dock()
      return
    }
    if (room) {
      client.send({ type: 'configure', mode: selected, difficulty, capacity, fillBots })
      manualRoom = true
      dismiss()
      dock()
      measure()
    } else connect({ type: 'create', vote }, true)
  }
  sheet(
    hosted ? 'Play with friends' : 'Bot match',
    '<div id="sizes" class="seg" role="group" aria-label="Runners"></div><p id="sizeHint"></p>',
  )
  const redraw = () => {
    for (const b of $('sizes').children) {
      const on = b.textContent === size + 'P'
      b.classList.toggle('active', on)
      b.setAttribute('aria-pressed', on)
    }
    label(
      'sizeHint',
      !hostControls
        ? 'The host sets the room size before you ready up.'
        : !hosted
          ? 'You and ' + (size - 1) + ' AI ' + (size === 2 ? 'rival' : 'rivals') + '.'
          : fill
            ? 'All connected players ready up. Bots take empty seats.'
            : 'Ready up with ' + size + ' players to start.',
    )
  }
  for (const n of [2, 3, 4]) {
    const b = button(
      n + 'P',
      () => {
        size = n
        redraw()
      },
      '',
      $('sizes'),
    )
    b.disabled = !hostControls || n < friendCount()
  }
  if (hosted) {
    const b = button(
      '',
      () => {
        fill = !fill
        toggleFill()
        redraw()
      },
      'toggle',
    )
    b.id = 'fillBots'
    b.setAttribute('role', 'switch')
    b.disabled = !hostControls
    function toggleFill() {
      b.setAttribute('aria-checked', String(fill))
      b.innerHTML = 'Fill empty seats with bots <b>' + (fill ? 'ON' : 'OFF') + '</b>'
    }
    toggleFill()
  }
  redraw()
  if (hostControls)
    button(!hosted ? 'Apply' : manualRoom && room ? 'Update room' : 'Create room', host, 'primary').id =
      'confirmRoom'
  if (hosted) button('Join by code', () => joinSheet())
  button('Back', dismiss, 'back')
}
$('leave').onclick = () => home(false)
function localStart(type) {
  disconnect()
  client = new Local(type, vote, choice, difficulty, { capacity, ...identityPacket() })
  if (mode === 'result' || mode === 'game') {
    client.start -= 2100
    client.game.quickStart = true
    client.frame(performance.now())
  }
  start()
}
function ready() {
  client.send({
    type: room.hostIndex === client.index ? 'start' : 'ready',
    ...identityPacket(),
    loaded: !room.seats[client.index].ready,
  })
}
$('bot').onclick = () =>
  manualRoom && room ? ready() : localStart(selected === 'classic' ? 'bot' : selected)
$('solo').onclick = () => {
  if (room && friendCount() > 1)
    sheet('Leave this room?', '<p>Practice is a solo run.</p>', [
      ['Start practice', () => localStart('solo'), 'primary'],
      ['Back', dismiss],
    ])
  else localStart('solo')
}

function start() {
  soundtrack('run')
  $('caught').hidden = true
  // The lobby can compact seats before the last capture animation finishes.
  roundSeat = client.game.localIndex ?? client.index
  receipt = [client.game.matchSeed, client.round ?? Date.now(), roundSeat].join('/')
  lastCoins = 0
  $('captureTitle').hidden = true
  $('hud').classList.remove('watchMode', 'captured')
  if (room) for (const seat of room.seats) if (seat) seat.ready = false
  client.game.quickStart ||= mode !== 'home'
  mode = 'game'
  paused = liveBoard = false
  document.body.className = 'running'
  dismiss()
  notice('')
  resetSound()
  buffer.reset()
  ending = fallAt = frames = meterStart = clicks = 0
  $('home').hidden = !!client.game.quickStart
  $('home').inert = true
  $('hud').style.setProperty('--reveal', client.game.quickStart ? '1' : '0')
  $('count').style.translate = ''
  $('broadcast').style.opacity = client.game.quickStart ? '1' : '0'
  if (!client.game.quickStart) sound('alert')
  $('hud').hidden = false
  $('watch').hidden = $('hints').hidden = $('patrol').hidden = true
  $('hints').style.opacity = 1
  hornAt = -1
  const single = ['free', 'trial'].includes(client.game.track.mode)
  $('hud').classList.toggle('soloRace', single)
  $('badges').hidden = client.game.state.players.length < 2
  $('telemetry').hidden = !single
  const players = client.game.state.players
  $('badges').replaceChildren()
  for (const [i, p] of players.entries()) {
    const b = button('', () => focusPlayer(i), 'badge', $('badges'))
    b.style.setProperty('--seat', SEAT_COLORS[i])
    b.innerHTML = '<em></em><span>' + p.id + '</span><small></small><b></b>'
    b.querySelector('small').textContent = playerName(p)
    b.title = playerName(p)
    b.disabled = true
  }
  prior = players.map(() => ({ hits: 0, tokens: 0, out: false, warn: false }))
  watch = roundSeat
  prevTick = -61
  previousFree = players.length
  toastUntil = -61
  label('fps', '– FPS')
  label('toast', '')
  label('event', '')
  label('count', '')
  // Present this match's countdown and telemetry in the same task as
  // revealing the HUD. The previous race's score must never flash at start.
  const state = client.game.state
  hud(state, players[watch], state.tick)
}
function call(id, msg, red = false) {
  const el = $(id)
  el.classList.toggle('urgent', red)
  if (el.textContent !== msg) {
    el.textContent = msg
    if (msg) pop(el)
  }
}
function toast(msg, t, duration = 34, red = false) {
  call('toast', msg, red)
  toastUntil = t + duration
}
const ringLabels = {
  surge: ['Surge', '#ff9759'],
  spring: ['Spring', '#70efff'],
  magnet: ['Magnet', '#ffcf54'],
  shield: ['Shield', '#9abcff'],
}
const rings = {}
for (const kind of powerKinds) {
  const ring = document.createElement('div')
  const [title, color] = ringLabels[kind]
  ring.style.setProperty('--aura', color)
  ring.innerHTML = '<i></i><span>' + title + '</span>'
  rings[kind] = ring
  $('powerHud').append(ring)
}
function hideIf(id, value) {
  const el = $(id)
  if (el.hidden !== value) el.hidden = value
}
function updatePowers(p, tick) {
  const coins = p.coins || 0
  if (coins > lastCoins && !opts.reduce) pop($('coinCount'))
  lastCoins = coins
  label('coinCount', coins)
  let any = false
  for (const kind of powerKinds) {
    const ring = rings[kind],
      left = expires(p, kind) - tick
    const hidden = p.out || !active(p, kind) || left <= 0
    if (ring.hidden !== hidden) ring.hidden = hidden
    if (hidden) continue
    any = true
    ring.style.setProperty('--arc', Math.min(1, left / durations[kind]) * 360 + 'deg')
    ring.classList.toggle('expiring', left <= 30 && !opts.reduce)
    const dial = ring.firstElementChild,
      seconds = String(Math.ceil(left / 20))
    if (dial.dataset.time !== seconds) dial.dataset.time = seconds
  }
  hideIf('powerHud', !any)
}
// Keep seat order in the DOM for spectator controls. Ties use seat order.
function positionRow(players, i, el, old) {
  const q = players[i]
  let rank = 0
  for (let j = 0; j < players.length; j++) {
    const other = players[j]
    if (raceOrder(other, q) < 0) rank++
  }
  if (rank !== old.position || old.out !== q.out) {
    el.style.setProperty('--place', rank)
    el.firstElementChild.textContent = q.out ? 'OUT' : String(rank + 1)
    if (old.position != null && !opts.reduce && !q.out)
      el.animate(
        [{ boxShadow: '0 0 12px var(--seat), inset 0 0 9px var(--seat)' }, { boxShadow: 'none' }],
        { duration: 460 },
      )
    old.position = rank
  }
  const meters = Math.floor(q.distance) + 'm'
  if (el.lastElementChild.textContent !== meters) el.lastElementChild.textContent = meters
}
let captureNoticeTimer
function focusPlayer(n) {
  const s = client.game.state
  if (!s.players[roundSeat].out || s.players[n].out || s.over || n === watch) return
  if (watch === roundSeat) {
    const me = s.players[roundSeat]
    label('caught', 'CAUGHT · ' + ordinal(me.rank).toUpperCase() + ' · ' + reason(me))
    $('caught').hidden = false
    clearTimeout(captureNoticeTimer)
    captureNoticeTimer = setTimeout(() => {
      $('caught').hidden = true
    }, 2500)
  }
  label('toast', '')
  watch = n
  lastCoins = s.players[n].coins || 0
  prevTick = s.tick - 1
  fallAt = 0
  hornAt = -1
  $('watch').hidden = false
  $('hud').classList.add('watchMode')
  $('watching').style.setProperty('--runner', SEAT_COLORS[n])
  label('watchName', playerName(s.players[n]))
}
function nextWatch(dir = 1) {
  const s = client.game.state
  for (let i = 1; i <= s.players.length; i++) {
    const n = (watch + i * dir + s.players.length) % s.players.length
    if (!s.players[n].out) {
      focusPlayer(n)
      return
    }
  }
}
$('switch').onclick = () => nextWatch(1)
$('prevWatch').onclick = () => nextWatch(-1)
function bankReward(s) {
  const pay = rewards(s.players[roundSeat], s.tick, s.players.length)
  account.pay(receipt, pay)
  balance()
  return pay
}
$('exitWatch').onclick = () => {
  const s = client.game.state
  if (!s.players[roundSeat].out) return
  const pay = bankReward(s)
  record(client.game, roundSeat)
  home(false)
  notice('+' + pay.total + ' Kite Coins' + (account.transient ? ' · Session only' : ''))
}
$('results').onclick = () => {
  liveBoard = true
  sheet('Live standings', '<div id="live"></div>', [['Back to race', resume, 'primary']])
  $('live').replaceChildren(timeline(client.game.state, roundSeat, true))
}
function hud(s, p, tick) {
  const t = s.tick,
    me = s.players[roundSeat]
  const track = client.game.tracks[watch],
    kind = track.mode,
    trial = kind === 'trial',
    endless = kind === 'free',
    rush = kind === 'rush'
  const timed = !trial && !endless && !rush
  const seconds = Math.floor(t / 20),
    sudden = isSudden(track, t)
  const warn = p.until > t && t >= 0
  soundtrack(
    p.out || s.over || !$('overlay').hidden
      ? 'duck'
      : warn || sudden || active(p, 'surge')
        ? 'chase'
        : 'run',
  )
  hideIf('patrol', p.out || s.over || (!warn && !sudden))
  if (!$('patrol').hidden) {
    label('danger', sudden ? 'Sudden death' : 'Patrol close')
    label('seconds', sudden ? '1 HIT' : pad(Math.ceil((p.until - t) / 20)) + 's')
    const bar = $('patrol').querySelector('i')
    const scale = 'scaleX(' + (sudden ? 1 : Math.min(1, Math.max(0, (p.until - tick) / 160))) + ')'
    if (bar.style.transform !== scale) bar.style.transform = scale
  }
  if (!s.over && !p.out)
    mix(Math.max(0, Math.min(1, tick / 2000)), warn || sudden, sudden, world.proximity)
  else quiet()
  if (t === prevTick) return
  if (t >= toastUntil) label('toast', '')
  const free = s.players.reduce((n, q) => n + Number(!q.out), 0)
  // Refresh derived metres on replay seeks as well as normal snapshots.
  for (const runner of s.players) runner.distance = t <= 0 ? 0 : raceDistance(runner, track)
  const newHit = me.hits > prior[roundSeat].hits
  for (let i = 0; i < s.players.length; i++) {
    const q = s.players[i],
      old = prior[i],
      danger = !q.out && t >= 0 && q.until > t
    if (!old.out && q.out && i !== roundSeat) {
      if (!newHit) toast(playerName(q) + ' caught · ' + ordinal(q.rank), t)
      sound('caught')
    }
    if (i === roundSeat) {
      if (q.tokens > old.tokens) sound('kite')
      if (newHit) {
        sound('hit')
        vibrate('hit')
        toast(
          (q.out ? 'Caught · ' : '') + reason(q) + (trial ? ' · +2.0s' : ''),
          t,
          client.mode === 'solo' ? 23 : 34,
          true,
        )
        setTimeout(() => {
          if (mode === 'game') vibrate(q.out ? 'capture' : 'warning')
        }, 130)
      }
      if (old.warn && !danger && !q.out && !sudden) {
        sound('clear')
        toast('Patrol clear', t)
      }
    }
    const el = $('badges').children[i]
    if (s.players.length > 1) positionRow(s.players, i, el, old)
    const canSwitch = watch !== roundSeat && !q.out && !s.over
    if (el.disabled === canSwitch) el.disabled = !canSwitch
    if (el.getAttribute('aria-current') !== String(watch === i))
      el.setAttribute('aria-current', String(watch === i))
    if (old.warn !== danger || old.out !== q.out || prevTick === -61) {
      el.className = 'badge' + (q.out ? ' out' : danger ? ' warn' : '')
      el.dataset.rank = q.rank ? ordinal(q.rank) : ''
      el.setAttribute(
        'aria-label',
        q.id +
          ' ' +
          playerName(q) +
          (q.out ? ' captured ' + ordinal(q.rank) : danger ? ' warned' : ' free'),
      )
    }
    old.warn = danger
    old.out = q.out
    old.hits = q.hits
    old.tokens = q.tokens
  }
  if (free !== previousFree) pop($('free'))
  if (previousFree > 2 && free === 2) {
    sound('duel')
    if (!newHit) toast($('toast').textContent + ' · FINAL DUEL', t, 43)
  }
  if (timed && prevTick < 1500 && t >= 1500) sound('warning')
  if (prevTick < (rush ? 0 : DEATH) && sudden) sound('duel')
  if (client.game.track.vote) {
    if (prevTick < 700 && t >= 700) sound('open')
    if (prevTick < 760 && t >= 760) sound('lock')
  }
  if (seconds !== Math.floor(prevTick / 20)) {
    if (seconds < 0) sound('count', -seconds)
    if (seconds === 0) sound('go')
    const elapsed = Math.max(0, seconds),
      clock = document.querySelector('time')
    clock.textContent = pad(Math.floor(elapsed / 60)) + ':' + pad(elapsed % 60)
    clock.className =
      'glass' + (rush || (timed && seconds >= 75) ? ' danger' : timed && seconds >= 70 ? ' warn' : '')
    if (liveBoard && $('live')) $('live').replaceChildren(timeline(s, roundSeat, true))
  }
  let event = ''
  if (rush && t >= 0 && t < 55) event = 'Rush · 1 hit = out'
  else if (timed && t >= 1800 && t < 1860 && s.players.length > 1) event = 'Endless chase'
  else if (timed && t >= 1500 && t < 1660)
    event = sudden ? 'Sudden death · 1 hit = out' : 'Sudden death in ' + (80 - seconds) + 's'
  else if (client.game.track.vote && t >= 700 && t < 820)
    event =
      t < 760
        ? 'Signal vote · ◀ Jumps | ▶ Slides'
        : (s.winner === 'JUMPS' ? '▲ ' : '▼ ') + s.winner + ' × 2'
  else if (client.mode === 'solo' && t > 10 && t < 260) {
    if (t < 80) event = '▲ Jump over the crate'
    else if (t >= 109 && t < 170) event = '▼ Slide under the beam'
    else if (t >= 198) event = '◀ ▶ Dodge the lane barrier'
  }
  const next = track.rows[p.next ?? s.next]
  const ahead = next?.tick - (p.progress ?? s.progress)
  if (next?.pattern.includes('t') && ahead <= 29 * (p.rate || 1)) {
    if (hornAt !== next.tick) {
      hornAt = next.tick
      sound('trolley', next.pattern.indexOf('t') - 1)
    }
    event = 'Trolley · Dodge ' + ['left lane', 'center lane', 'right lane'][next.pattern.indexOf('t')]
  } else if (next?.section === 8 && ahead < 26)
    event = next.pattern === 'ccc' ? 'Jump then dive' : 'Dive now'
  call('event', event, sudden || (timed && t >= 1500))
  call('count', t < 0 ? String(Math.ceil(-t / 20)) : t < 14 ? 'GO!' : '')
  if (trial || endless) {
    label('free', Math.floor(s.meters) + ' m')
    const clock = document.querySelector('time'),
      pb = client.game.best
    if (trial) {
      const ms = Math.max(0, t * 50) + s.penalty
      clock.textContent = clockTime(ms)
      const delta = pb ? split(pb.frames, s.meters, ms) : 0
      label('metric', 'Flow +' + Math.round(s.flow * 100) + '%')
      label(
        'split',
        (pb
          ? 'Ghost ' +
            (Math.abs(delta) < 5 ? 'even' : (delta >= 0 ? '+' : '') + (delta / 1000).toFixed(2) + 's')
          : 'Goal 1,000 m') + (s.penalty ? ' · +' + s.penalty / 1000 + 's' : ''),
      )
    } else {
      clock.textContent = s.score + ' pts'
      label('metric', '◆ ' + s.streak + ' · ×' + s.multiplier)
      label(
        'split',
        'Best ' +
          Math.max(pb?.distance || 0, Math.floor(s.meters)) +
          ' m · ' +
          Math.max(pb?.score || 0, s.score) +
          ' pts',
      )
    }
  } else label('free', kind === 'solo' ? 'Practice' : pad(free) + ' FREE')
  label('tokens', p.tokens)
  updatePowers(p, tick)
  hideIf('hints', !first || me.out || t < 0)
  prevTick = t
  previousFree = free
}
function rematchLabel() {
  const b = $('rematch')
  if (!b || !room) return
  const ready = room.seats[client.index]?.ready
  b.textContent =
    (ready ? 'Waiting · ' : 'Rematch · Keep room ') +
    readyCount() +
    '/' +
    (fillBots ? friendCount() : capacity)
  b.title = ready ? 'Cancel ready' : 'Ready for rematch'
}
function finish(s) {
  mode = 'result'
  soundtrack('result')
  fanfare()
  quiet()
  liveBoard = false
  $('hud').hidden = true
  const me = s.players[roundSeat],
    solo = client.mode === 'solo',
    win = me.rank === 1 && !me.out
  const why = me.out ? reason(me) : solo ? 'Practice complete' : 'Last runner standing'
  const result = record(client.game, roundSeat),
    kind = client.game.track.mode
  const note =
    '<p class="pb">' +
    (result.unsaved
      ? 'Storage unavailable'
      : result.improved
        ? result.first
          ? 'First run saved'
          : 'New personal best'
        : summary(kind, result.best)) +
    '</p>'
  if (kind === 'trial') {
    sheet(
      medal(s.finishMs, difficulty) + ' · 1,000 m',
      '<div class="resultScore">' +
        clockTime(s.finishMs) +
        '</div><p>Run ' +
        clockTime(s.finishMs - s.penalty) +
        ' · Penalty +' +
        s.penalty / 1000 +
        's · ◆ ' +
        me.tokens +
        '</p>' +
        note,
    )
  } else if (kind === 'free') {
    sheet(
      Math.floor(s.meters) + ' m',
      '<div class="resultScore">' +
        s.score +
        ' pts</div><p>' +
        why +
        ' · ◆ ' +
        me.tokens +
        '</p>' +
        note,
    )
  } else if (solo)
    sheet(
      me.out ? 'Captured' : 'Run complete',
      '<b class="' +
        (win ? '' : 'loss') +
        '">' +
        why +
        '</b><p>Practice · ' +
        (s.tick / 20).toFixed(1) +
        's · ' +
        me.hits +
        ' hits · ◆ ' +
        me.tokens +
        '</p>' +
        note,
    )
  else {
    sheet(ordinal(me.rank) + ' place', '<b class="' + (win ? '' : 'loss') + '"></b>' + note)
    const resultLabel = $('panel').querySelector('b')
    resultLabel.textContent = why
    const details = document.createElement('details')
    details.innerHTML = '<summary>Race timeline</summary>'
    details.append(timeline(s, roundSeat, false))
    $('panel').append(details)
  }
  const pay = bankReward(s)
  $('panel').insertAdjacentHTML(
    'beforeend',
    '<section id="earnings"><strong>+' +
      pay.total +
      ' Kite Coins</strong><div><span>Collected<b>' +
      pay.coins +
      '</b></span><span>Survival<b>+' +
      pay.survival +
      '</b></span><span>Placement<b>+' +
      pay.placement +
      '</b></span></div><small>' +
      (account.transient ? 'Session only · ' : '') +
      'Balance · ' +
      account.data.balance +
      '</small></section>',
  )
  const footer = document.createElement('footer')
  $('panel').append(footer)
  button(
    'Rematch',
    () => (client.mode === 'room' ? ready() : localStart(client.mode)),
    'primary',
    footer,
  ).id = 'rematch'
  rematchLabel()
  const pair = document.createElement('div')
  pair.className = 'pair'
  footer.append(pair)
  button(
    'Change runner',
    () => {
      if (room?.seats[client.index]?.ready) ready()
      home(true)
      notice('Swipe to choose a runner')
    },
    '',
    pair,
  )
  button('Lobby', () => home(true), '', pair)
  if (s.players.length > 1) {
    const panel = $('panel')
    panel.dataset.page = 'podium'
    const detail = panel.querySelector('details')
    detail.append(panel.querySelector('.pb'), pair.firstElementChild)
    panel.append(detail)
    const ordered = [...s.players].sort((a, b) => a.rank - b.rank)
    const champion = ordered[0]
    const title = $('champion')
    title.textContent = ordered[1].rank === 1 ? 'Shared victory' : playerName(champion) + ' wins!'
    label('eventName', kind === 'rush' ? 'Sudden Death Rush' : 'Knockout')
    const labels = $('medals')
    labels.replaceChildren()
    const entries = ordered.map((player) => {
      const badge = document.createElement('div')
      const rank = document.createElement('b')
      rank.textContent = ordinal(player.rank)
      const name = document.createElement('span')
      name.textContent = playerName(player)
      badge.append(rank, name)
      badge.title = name.textContent
      labels.append(badge)
      return { player, badge }
    })
    world.ceremony(entries, performance.now(), opts.reduce, panel)
  } else if (win && !opts.reduce) celebrate()
}
function consumeInput(state, tick, now) {
  if (!buffer.queue.length) return
  const me = state.players[roundSeat]
  const d = client.lost ? '' : buffer.fire(me, tick, now, true)
  if (d && !state.over) {
    client.input(d, now)
    sound(d)
    if (d === 'left' || d === 'right') vibrate('dodge')
    if (first && ++clicks === 2)
      requestAnimationFrame(() => {
        if (mode !== 'game' || clicks < 2) return
        save('kr.trained', 'yes')
        $('hints').style.opacity = 0
        setTimeout(() => {
          first = false
          $('hints').hidden = true
        }, 250)
      })
  }
}
function run(now) {
  const s = client.game.state
  const tick = s.over ? s.tick : client.frame(now, consumeInput)
  const state = client.game.state,
    me = state.players[roundSeat]
  consumeInput(state, tick, now)
  if (state.players[watch].out) {
    fallAt ||= now
    // Only the local capture owns the outro. Keep the spectator controls
    // available when the watched runner is eliminated.
    if (!state.over && (watch !== roundSeat || now - fallAt >= 2200)) nextWatch()
  }
  hideIf('captureTitle', !fallAt || now - fallAt < 550)
  $('hud').classList.toggle('captured', !!fallAt)
  const p = state.players[watch]
  if ((tick < 0 || prevTick < 0) && !client.game.quickStart) {
    const c = intro(tick, transition)
    if (c.fade === 1) $('home').hidden = true
    else {
      $('home').style.opacity = 1 - c.fade
      $('home').style.transform = opts.reduce ? 'none' : 'translateY(' + c.fade * 18 + 'px)'
    }
    $('hud').style.setProperty('--reveal', c.hud)
    $('broadcast').style.opacity = c.numeral
    $('count').style.translate = '0 ' + -9 * (1 - c.orbit) + 'dvh'
  }
  hud(state, p, tick)
  world.render(client.game, p, tick, now, opts.reduce, opts.blur, ghostLevel)
  if (opts.fps) {
    if (!meterStart) meterStart = now
    else frames++
    if (now - meterStart >= 650) {
      label('fps', Math.round((frames * 1000) / (now - meterStart)) + ' FPS')
      frames = 0
      meterStart = now
    }
  }
  if (state.over) {
    if (!ending) {
      ending = now
      sound(!me.out && me.rank === 1 ? 'win' : 'caught')
      dismiss()
    }
    if (fallAt ? now - fallAt >= 2200 : now - ending >= 1050) finish(state)
  }
}
let lastStage = -Infinity
function loop(now) {
  if (!document.hidden) {
    const store = document.body.classList.contains('preview')
    if (
      mode === 'home' &&
      (now - turnAt < 800 || now - lastStage >= ($('overlay').hidden || store ? 32 : 85))
    ) {
      if (store) world.stage(preview.id, now, preview.layout, turnAt, preview.gear, true)
      else world.stage(choice, now, layout, turnAt, account.data.gear)
      lastStage = now
    } else if (mode === 'game' && !paused) run(now)
    else if (mode === 'result' && $('panel').dataset.page === 'podium') world.podium(now)
  }
  frame = requestAnimationFrame(loop)
}
function intent(d) {
  if (
    !d ||
    mode !== 'game' ||
    paused ||
    client.lost ||
    !canSteer(client.game.state.tick) ||
    client.game.state.over ||
    client.game.state.players[roundSeat].out
  )
    return
  const now = performance.now()
  const tick = client.frame(now, consumeInput)
  buffer.push(d, now)
  // Send valid swipes immediately, before the next render or referee tick.
  consumeInput(client.game.state, tick, now)
}
function swipe(e) {
  if (!touch || touch.id !== e.pointerId) return
  const x = touch.x,
    y = touch.y
  const d = drag(touch, e.clientX, e.clientY)
  if (!d) return
  if (touch.stage) {
    if (d === 'left' || d === 'right') choose(d === 'left' ? 1 : -1)
    touch = null
    return
  }
  intent(d)
  if (!opts.reduce)
    requestAnimationFrame(() => {
      const circle = $('ripple')
      circle.style.left = x + 'px'
      circle.style.top = y + 'px'
      circle.animate(
        [
          { opacity: 0.68, transform: 'scale(.25)' },
          { opacity: 0, transform: 'scale(1.32)' },
        ],
        180,
      )
    })
}
document.addEventListener('pointerdown', (e) => {
  unlock()
  if (!e.isPrimary || !$('overlay').hidden || e.target.closest('button')) return
  if (mode === 'home' && !e.target.closest('#showcase')) return
  if (mode === 'game' || mode === 'home')
    touch = { x: e.clientX, y: e.clientY, id: e.pointerId, stage: mode === 'home' }
})
document.addEventListener('pointermove', swipe, { passive: true })
document.addEventListener('pointerup', (e) => {
  if (touch?.id === e.pointerId) touch = null
  unlock()
})
document.addEventListener('pointercancel', () => (touch = null))
document.addEventListener('click', (e) => {
  unlock()
  if (e.target.closest('button')) sound('click')
})
document.addEventListener(
  'gesturestart',
  (e) => {
    if (mode === 'game' && $('overlay').hidden) e.preventDefault()
  },
  { passive: false },
)
const keys = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  KeyW: 'up',
  KeyA: 'left',
  KeyS: 'down',
  KeyD: 'right',
  Space: 'up',
}
document.addEventListener('keydown', (e) => {
  unlock()
  if (e.repeat) return
  if (e.code === 'Escape') {
    if (mode === 'result') home(true)
    else if (!$('overlay').hidden) resume()
    else if (mode === 'game') settings()
    return
  }
  if (!$('overlay').hidden || !keys[e.code]) return
  if (mode === 'game') {
    e.preventDefault()
    intent(keys[e.code])
  } else if (mode === 'home' && ['ArrowLeft', 'ArrowRight'].includes(e.code))
    choose(e.code === 'ArrowLeft' ? -1 : 1)
})
document.addEventListener('visibilitychange', () => {
  closeAudio()
  if (document.hidden) {
    quiet()
    buffer.reset()
    if (mode === 'game' && !paused && client.mode !== 'room' && !ending) settings()
  }
})
identity()
dock()
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    try {
      world = createScene($('world'), quality)
      measure()
      setupLocker(() => choice, syncIdentity)
      world.stage(choice, performance.now(), layout, turnAt, account.data.gear)
      prepareMusic()
      loading = false
      $('cover').hidden = true
      dock()
      if (params.has('room')) joinSheet(params.get('room'))
      else if (hosted) connect({ type: 'create', vote }, false)
      frame = requestAnimationFrame(loop)
    } catch (e) {
      console.error(e)
      $('cover').hidden = true
      sheet(
        'Graphics unavailable',
        '<p>Open KITE RAIL in a WebGL 2 browser with hardware acceleration enabled.</p>',
        [['Reload', () => location.reload(), 'primary']],
      )
    }
  }),
)
