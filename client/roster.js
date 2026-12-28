export const SEAT_COLORS = Object.freeze(['#ff6585', '#ffca34', '#37e5ff', '#a3ff12'])
export const runners = [
  {
    id: 'aarav',
    name: 'Aarav',
    coat: 0x0abea2,
    accent: 0xc7ff36,
    swatch: '#52efc7',
    detail: 'Tech hoodie · Lime visor',
  },
  {
    id: 'riya',
    name: 'Riya',
    coat: 0xffac09,
    accent: 0xffce39,
    swatch: '#ffba27',
    detail: 'Marigold jacket · Dusk scarf',
  },
  {
    id: 'kabir',
    name: 'Kabir',
    coat: 0xf63542,
    accent: 0xff662b,
    swatch: '#ff6359',
    detail: 'Varsity bomber · Snapback',
  },
  {
    id: 'zoya',
    name: 'Zoya',
    coat: 0x0882e8,
    accent: 0x54faff,
    swatch: '#5dd6ff',
    detail: 'Windbreaker · Neon headphones',
  },
  {
    id: 'dev',
    name: 'Dev',
    coat: 0x6730bd,
    accent: 0xffaf28,
    swatch: '#b38bff',
    detail: 'Kurta hoodie · Gold bandana',
  },
]
export const defaultId = 'riya'
export function runnerId(value, fallback = defaultId) {
  return runners.some((r) => r.id === value) ? value : fallback
}
export function character(id) {
  return runners.find((r) => r.id === id) || runners[1]
}
export function dressLocal(game, choice) {
  const id = runnerId(choice)
  const start = runners.findIndex((r) => r.id === id)
  const players = game.state.players
  players[0].runnerId = id
  // Never advance the gameplay RNG for cosmetics.
  for (let i = 1; i < players.length; i++) players[i].runnerId = runners[(start + i) % runners.length].id
}
