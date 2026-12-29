import { $, button, sheet, dismiss, pop, notice, label } from './interface.js'
import { catalog, cleanName, cleanGear, wallet, dailyPrizes } from './profile.js'
import { character } from './roster.js'
import { sound, fanfare } from './audio.js'

export const account = wallet()
export const preview = { id: '', gear: {}, layout: { x: 0, y: 0, height: 0 } }
const categories = { hat: 'Hats', trail: 'Trails', emote: 'Emotes' }
const coin = '<i class="coinIcon" aria-hidden="true"></i>'
export function balance() {
  label('wallet', account.data.balance.toLocaleString())
  $('daily').classList.toggle('available', !account.daily().claimed)
}
export function outfitName(gear) {
  const items = Object.keys(categories)
    .filter((k) => gear[k])
    .map((k) => catalog[k][gear[k]].name)
  return items.join(' · ')
}
export function prepPreview() {
  if (!document.body.classList.contains('preview')) return
  // Ignore the drawer's entrance transform when framing the preview.
  const panel = $('panel')
  const wide = panel.offsetLeft > innerWidth * 0.46
  const height = wide ? innerHeight : panel.offsetTop
  preview.layout.x = (wide ? panel.offsetLeft : innerWidth) / 2
  preview.layout.y = height * 0.52
  preview.layout.height = Math.max(95, height * 0.83)
}
function display(id, gear) {
  preview.layout.victory = null
  preview.id = id
  preview.gear = cleanGear(gear)
  document.body.classList.add('preview')
  $('panel').dataset.page = 'store'
  prepPreview()
}
export function inspect(id, seat) {
  const name = cleanName(seat?.name, character(id).name)
  const gear = cleanGear(seat?.gear)
  sheet(name, '<p></p>', [['Back to lobby', dismiss, 'primary']])
  $('panel').querySelector('p').textContent = outfitName(gear) || character(id).detail
  display(id, gear)
}
export function setupLocker(choice, update) {
  const panel = $('panel')
  new ResizeObserver(prepPreview).observe(panel)
  window.addEventListener('resize', prepPreview)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) balance()
  })
  window.addEventListener('storage', (event) => {
    if (event.key === 'kr.wallet.v2') {
      account.reload()
      balance()
    }
  })
  $('editName').onclick = () => {
    sheet(
      'Runner name',
      '<label for="customName">2–14 characters · Visible in your room</label><input id="customName" maxlength="28" autocomplete="off" spellcheck="false" enterkeyhint="done"><p id="nameError" role="status"></p>',
    )
    const input = $('customName')
    input.placeholder = character(choice()).name
    input.value = account.data.name
    const save = () => {
      const name = cleanName(input.value)
      if (!name || Array.from(input.value.trim()).length > 14) {
        label('nameError', 'Enter 2–14 letters or numbers.')
        input.focus()
        return
      }
      account.rename(name)
      dismiss()
      update()
    }
    input.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) save()
    }
    button('Save name', save, 'primary').id = 'saveName'
    if (account.data.name)
      button('Use runner name', () => {
        account.rename('')
        dismiss()
        update()
      })
    button('Back', dismiss, 'back')
    input.focus()
    input.select()
  }
  $('store').onclick = () => {
    let type = 'hat',
      id = account.data.gear.hat
    sheet(
      'Store',
      '<div id="funds">' +
        coin +
        '<b></b></div><button id="closeStore" aria-label="Close store">×</button><div class="seg" id="catalog"></div><div class="merch"><button id="older" aria-label="Previous item">‹</button><div aria-live="polite"><strong id="piece"></strong><small id="owned"></small></div><button id="newer" aria-label="Next item">›</button></div><div id="kitDots"></div>',
    )
    display(choice(), account.data.gear)
    $('closeStore').onclick = dismiss
    const buy = button(
      '',
      () => {
        if (!account.equip(type, id)) return
        sound('kite')
        update()
        draw()
        pop($('funds'))
      },
      'primary',
    )
    buy.id = 'buy'
    const equippedId = (key) => (key === 'emote' ? account.data.equippedEmote : account.data.gear[key])
    function draw() {
      const item = catalog[type][id],
        owned = account.owns(type, id),
        equipped = equippedId(type) === id
      preview.layout.victory = type === 'emote' ? id : null
      preview.layout.start = performance.now()
      preview.gear = type === 'emote' ? account.data.gear : { ...account.data.gear, [type]: id }
      for (const b of $('catalog').children) {
        b.className = b.dataset.type === type ? 'active' : ''
        b.setAttribute('aria-pressed', b.dataset.type === type)
      }
      $('funds').querySelector('b').textContent = account.data.balance.toLocaleString()
      panel.dataset.category = type
      panel.style.setProperty('--swatch', item.tint)
      label('piece', item.name)
      label(
        'owned',
        id +
          1 +
          ' / ' +
          catalog[type].length +
          '  ·  ' +
          (owned ? 'Owned' : item.price === null ? 'Daily exclusive' : item.price + ' Kite Coins'),
      )
      buy.disabled = equipped || (!owned && (item.price === null || item.price > account.data.balance))
      buy.textContent = equipped
        ? 'Equipped'
        : owned
          ? 'Equip'
          : item.price === null
            ? 'Unlock on day 7'
            : buy.disabled
              ? 'Need ' + (item.price - account.data.balance) + ' more coins'
              : 'Buy & equip · ' + item.price
      $('kitDots').innerHTML = catalog[type]
        .map((v, i) => '<i style="--t:' + v.tint + '" class="' + (i === id ? 'picked' : '') + '"></i>')
        .join('')
      prepPreview()
    }
    for (const [key, title] of Object.entries(categories)) {
      const b = button(
        title,
        () => {
          type = key
          id = equippedId(key)
          draw()
        },
        '',
        $('catalog'),
      )
      b.dataset.type = key
    }
    const daily = button('Daily', () => $('daily').click(), '', $('catalog'))
    daily.dataset.type = 'daily'
    const cycle = (d) => {
      id = (id + d + catalog[type].length) % catalog[type].length
      sound('switch', d)
      draw()
    }
    $('older').onclick = () => cycle(-1)
    $('newer').onclick = () => cycle(1)
    draw()
  }
  $('daily').onclick = () => {
    account.reload()
    const today = account.daily()
    sheet('Daily rewards', '<p id="streakInfo"></p><div id="calendar"></div>')
    panel.dataset.page = 'daily'
    const prizeButton = button(
      '',
      () => {
        if (account.claim()) {
          fanfare()
          pop($('calendar').children[today.index])
          balance()
          draw()
          notice(
            account.transient
              ? 'Saved for this session only'
              : today.prize
                ? '+' + today.prize + ' Kite Coins'
                : 'Crown of Kites unlocked',
          )
        }
      },
      'primary',
    )
    prizeButton.id = 'claim'
    button('Done', dismiss, 'back')
    for (let i = 0; i < 7; i++) {
      const d = document.createElement('div')
      d.innerHTML =
        '<small>DAY ' +
        (i + 1) +
        '</small><strong>' +
        (i === 6 && !account.owns('hat', 7)
          ? '<svg viewBox="0 0 24 24"><path d="M2 5l5 6 5-8 5 8 5-6-3 13H5zM6 21h12"/></svg>Crown of Kites'
          : coin + (dailyPrizes[i] || 250)) +
        '</strong>'
      $('calendar').append(d)
    }
    function draw() {
      const { index, claimed, prize } = account.daily()
      for (const [i, d] of Array.from($('calendar').children).entries())
        d.className = i < index || (i === index && claimed) ? 'claimed' : i === index ? 'today' : ''
      label(
        'streakInfo',
        claimed
          ? 'Day ' + (index + 1) + ' claimed · Come back tomorrow'
          : 'Claim each day to keep your streak.',
      )
      prizeButton.textContent = claimed
        ? 'Claimed today'
        : prize
          ? 'Claim ' + prize + ' coins'
          : 'Claim Crown of Kites'
      prizeButton.disabled = claimed
    }
    draw()
  }
  balance()
}
