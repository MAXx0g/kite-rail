import { character, runners, SEAT_COLORS } from './roster.js'
import { cleanName } from './profile.js'
export const $ = (id) => document.getElementById(id)
export const ordinal = (n) => n + ['', 'st', 'nd', 'rd', 'th'][n]
export const pad = (n) => String(n).padStart(2, '0')
export const read = (key, otherwise) => {
  try {
    return localStorage.getItem(key) ?? otherwise
  } catch {
    return otherwise
  }
}
export function save(k, v) {
  try {
    localStorage.setItem(k, String(v))
  } catch {}
}
export function label(id, text) {
  if ($(id).textContent !== String(text)) $(id).textContent = text
}
export function reason(p) {
  const cause = p.cause === 'Disconnected' ? p.cause : p.hitCause || p.cause
  return (p.suddenHit ? 'Sudden Death hit · ' : '') + cause
}
export function pop(el) {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    el.animate(
      [{ scale: '.82', opacity: 0 }, { scale: '1.07', opacity: 1, offset: 0.7 }, { scale: '1' }],
      { duration: 250 },
    )
}
export function badge(i, id, extra = '') {
  return (
    '<span class="badge ' +
    extra +
    '" style="--c:' +
    (id ? character(id).swatch : '#a6b0bf') +
    '">' +
    'ABCD'[i] +
    '</span>'
  )
}
let timer
export function notice(msg, delay = 2450) {
  clearTimeout(timer)
  label('notice', msg)
  timer = setTimeout(() => label('notice', ''), delay)
}
export function button(title, action, css = '', parent = $('panel')) {
  const b = document.createElement('button')
  b.textContent = title
  b.className = css
  b.onclick = action
  parent.append(b)
  return b
}
let opener
export function sheet(title, content = '', buttons = []) {
  notice('')
  $('honors').hidden = true
  $('panel').removeAttribute('data-category')
  document.body.classList.remove('preview')
  $('panel').removeAttribute('data-page')
  if ($('overlay').hidden) opener = document.activeElement
  $('overlay').hidden = false
  $('panel').innerHTML = '<h2 id="title"></h2>' + content
  $('title').textContent = title
  for (const b of buttons) button(...b)
  $('panel').scrollTop = 0
  $('home').inert = $('hud').inert = true
  $('title').tabIndex = -1
  $('title').focus({ preventScroll: true })
}
export function dismiss() {
  document.body.classList.remove('preview')
  $('panel').removeAttribute('data-page')
  $('overlay').hidden = true
  $('panel').replaceChildren()
  $('home').inert = $('hud').inert = false
  if (opener?.isConnected) opener.focus({ preventScroll: true })
  opener = null
}
export function seats(room, index, id, bots, capacity, name, preview) {
  const members = []
  const list = $('seats')
  list.style.gridTemplateColumns = 'repeat(' + capacity + ',minmax(0,1fr))'
  while (list.children.length > capacity) list.lastElementChild.remove()
  for (let i = 0; i < capacity; i++) {
    const s = room?.seats[i] || room?.bots?.[i],
      you = i === index
    const runner = you
      ? id
      : bots
        ? runners[(runners.findIndex((r) => r.id === id) + i) % 5].id
        : s?.runnerId
    const tag = you ? 'YOU' : bots || s?.bot ? 'BOT' : !s ? 'OPEN' : s.online ? 'FRIEND' : 'AWAY'
    const ready = (bots && !you) || s?.ready
    const seat = $('seats').children[i] || document.createElement('button')
    seat.className = you ? 'seat self' : 'seat'
    seat.style.setProperty('--seat', SEAT_COLORS[i])
    seat.innerHTML =
      badge(i, runner, ready ? 'checked' : runner ? '' : 'empty') + '<b></b><small>' + tag + '</small>'
    seat.querySelector('b').textContent = runner
      ? cleanName(you ? name : s?.name, character(runner).name)
      : '—'
    seat.setAttribute(
      'aria-label',
      'ABCD'[i] + ' ' + tag + ' ' + seat.querySelector('b').textContent + (ready ? ' ready' : ''),
    )
    seat.onclick = () => preview(i, runner, s)
    if (!seat.isConnected) $('seats').append(seat)
    if (runner && (you || bots || s?.online || s?.bot)) {
      members.push({
        seat: i,
        presenceId: you ? 'local' : s?.presenceId || tag + i,
        id: runner,
        name: seat.querySelector('b').textContent,
        role: you ? 'YOU' : tag === 'BOT' ? 'BOT' : i === room?.hostIndex ? 'HOST' : 'FRIEND',
        ready: !!ready,
        gear: s?.gear,
      })
    }
  }
  return members.sort((a, b) => Number(b.seat === index) - Number(a.seat === index))
}
export function timeline(s, index, live) {
  const end = Math.max(1, s.tick)
  const elapsed = (p) => (p.out ? p.outTick : end)
  const sorted = [...s.players].sort((a, b) => a.rank - b.rank)
  let html = '<p>Survival · 0 to ' + (end / 20).toFixed(1) + 's</p>'
  for (const p of sorted) {
    const i = s.players.indexOf(p),
      who = character(p.runnerId)
    const seconds = elapsed(p)
    html +=
      '<div class="timeline" style="--c:' +
      who.swatch +
      '">' +
      badge(i, p.runnerId) +
      '<b data-runner="' +
      i +
      '"></b><small>' +
      (seconds / 20).toFixed(1) +
      's · ' +
      p.hits +
      ' hit' +
      (p.hits === 1 ? '' : 's') +
      ' · ◆ ' +
      p.tokens +
      '</small><div><i class="' +
      (p.out ? 'dead' : '') +
      '" style="width:' +
      Math.max(1, (seconds / end) * 100) +
      '%"></i></div></div>'
  }
  if (!live) {
    const ties = []
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1],
        b = sorted[i]
      if (a.out === b.out && elapsed(a) === elapsed(b)) {
        const result =
          a.hits !== b.hits ? 'Fewer hits' : a.tokens !== b.tokens ? 'More kites' : 'Shared place'
        if (result === 'Shared place') {
          if (i === 1 || sorted[i - 2].rank !== a.rank) {
            const tied = sorted.filter((p) => p.rank === a.rank).map((p) => p.id)
            ties.push(tied.join(' / ') + ' share ' + ordinal(a.rank))
          }
        } else ties.push(a.id + ' beats ' + b.id + ' · ' + result)
      }
    }
    if (ties.length) html += '<p>Tie-break · ' + ties.join('<br>') + '</p>'
  }
  const template = document.createElement('template')
  template.innerHTML = html
  for (const node of template.content.querySelectorAll('[data-runner]')) {
    const i = Number(node.dataset.runner),
      p = s.players[i]
    node.textContent =
      (p.rank ? ordinal(p.rank) + ' · ' : '') +
      cleanName(p.name, character(p.runnerId).name) +
      (index === i ? ' · You' : '')
  }
  return template.content
}
export function celebrate() {
  for (let i = 0; i < 27; i++) {
    const k = document.createElement('i')
    k.className = 'confetti'
    k.style.cssText =
      '--x:' +
      Math.random() * 98 +
      '%;--delay:' +
      Math.random() * 0.54 +
      's;--c:' +
      runners[i % 5].swatch
    $('overlay').append(k)
    setTimeout(() => k.remove(), 2500)
  }
}
