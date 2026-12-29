function line(items) {
  return items.map(([name, price, tint]) => ({ name, price, tint }))
}
export const catalog = {
  outfit: line([
    ['Default Varsity', 0, '#e9eaef'],
    ['Sunset Hoodie', 75, '#ff7543'],
    ['Indigo Street Kurta', 115, '#8772ff'],
    ['Neon Techwear', 165, '#48ffbd'],
    ['Gold Uttrayan Jacket', 260, '#ffcb42'],
    ['Midnight Tracksuit', 200, '#61749d'],
  ]),
  emote: line([
    ['Champion Fist Pump', 0, '#ffcb42'],
    ['Backflip Flex', 50, '#ff7952'],
    ['Uttrayan Bhangra', 75, '#ff4b98'],
    ['Street Shuffle', 100, '#48edff'],
    ['Too Easy (Dust Off)', 120, '#b499ff'],
    ['Breakdance Spin', 165, '#93f94c'],
    ['Sky Salute', 200, '#ffe388'],
  ]),
  hat: line([
    ['Original', 0, '#e9eaef'],
    ['Snapback Cap', 40, '#ff674d'],
    ['Street Beanie', 60, '#8a71fc'],
    ['Bucket Hat', 95, '#45b4ff'],
    ['Neon Visor', 120, '#52ffd9'],
    ['Festive Pagdi', 180, '#ff9357'],
    ['Studio Headphones', 215, '#63e0ff'],
    ['Crown of Kites', null, '#ffd55c'],
  ]),
  trail: line([
    ['Original', 0, '#e9eaef'],
    ['Golden Manja', 55, '#ffc142'],
    ['Cyan Pulse', 80, '#56f4ff'],
    ['Sunset Flame', 140, '#ff7745'],
    ['Rainbow Kite', 220, '#fc81c5'],
  ]),
}
export function validEmote(id) {
  return Number.isInteger(id) && id >= 0 && id < catalog.emote.length
}
export function cleanName(value, fallback = '') {
  if (typeof value !== 'string') return fallback
  const letters = Array.from(
    value
      .normalize('NFC')
      .replace(/<[^>]*>/g, '')
      .replace(/[^\p{L}\p{M}\p{N} _-]/gu, '')
      .replace(/ +/g, ' ')
      .trim(),
  )
    .slice(0, 14)
    .join('')
    .trim()
  return Array.from(letters).length >= 2 && /[\p{L}\p{N}]/u.test(letters) ? letters : fallback
}
export function cleanGear(value) {
  const result = { outfit: 0, hat: 0, trail: 0 }
  for (const k of Object.keys(result)) {
    const id = value?.[k]
    if (Number.isInteger(id) && catalog[k][id]) result[k] = id
  }
  return result
}
export const dailyPrizes = [50, 75, 100, 125, 150, 200, 0]
const calendar = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
export function rewards(p, end, count) {
  const coins = Math.max(0, p.coins || 0),
    survival = Math.max(0, Math.floor((p.out ? p.outTick : end) / 20)),
    placement = count === 1 ? 0 : [0, 60, 35, 20, 10][p.rank] || 0
  return { coins, survival, placement, total: coins + survival + placement }
}
export function wallet(storage) {
  const key = 'kr.wallet.v2'
  let data
  function reload() {
    let saved
    try {
      storage ??= globalThis.localStorage
      saved = JSON.parse(storage.getItem(key))
    } catch {}
    if (!saved && data) return
    const list = (k) => (Array.isArray(saved?.[k]) ? saved[k] : [])
    data = {
      name: cleanName(saved?.name),
      equippedEmote: validEmote(saved?.equippedEmote) ? saved.equippedEmote : 0,
      gear: cleanGear(saved?.gear),
      balance: Number.isSafeInteger(saved?.balance) ? Math.max(0, saved.balance) : 0,
      owned: list('owned'),
      receipts: list('receipts'),
      last: Number.isInteger(saved?.last) ? saved.last : -1,
      streak:
        Number.isInteger(saved?.streak) && saved.streak >= 0 && saved.streak <= 7 ? saved.streak : 0,
    }
    if (!owns('emote', data.equippedEmote)) data.equippedEmote = 0
    for (const k of Object.keys(data.gear)) if (!owns(k, data.gear[k])) data.gear[k] = 0
  }
  function owns(k, id) {
    return id === 0 || data.owned.includes(k + '/' + id)
  }
  reload()
  let transient = false
  function commit() {
    try {
      storage.setItem(key, JSON.stringify(data))
      transient = false
    } catch {
      transient = true
    }
    return true
  }
  function daily(date = new Date()) {
    const day = calendar(date),
      claimed = day <= data.last
    const index = claimed ? Math.max(0, data.streak - 1) : day === data.last + 1 ? data.streak % 7 : 0
    return { day, index, claimed, prize: dailyPrizes[index] || (owns('hat', 7) ? 250 : 0) }
  }
  return {
    get data() {
      return data
    },
    get transient() {
      return transient
    },
    reload,
    owns,
    daily,
    rename(name) {
      reload()
      data.name = cleanName(name)
      commit()
    },
    equip(k, id) {
      reload()
      const item = Object.hasOwn(catalog, k) && Number.isInteger(id) && catalog[k][id]
      if (!item) return false
      if (!owns(k, id)) {
        if (item.price === null || data.balance < item.price) return false
        data.balance -= item.price
        data.owned.push(k + '/' + id)
      }
      if (k === 'emote') data.equippedEmote = id
      else data.gear[k] = id
      return commit()
    },
    claim(date) {
      reload()
      const { day, index, claimed, prize } = daily(date)
      if (claimed) return false
      data.last = day
      data.streak = index + 1
      if (prize) data.balance += prize
      else data.owned.push('hat/7')
      return commit()
    },
    pay(id, award) {
      reload()
      if (data.receipts.includes(id) || !Number.isSafeInteger(award.total) || award.total < 0)
        return false
      data.receipts.push(id)
      if (data.receipts.length > 128) data.receipts.shift()
      data.balance += award.total
      return commit()
    },
  }
}
