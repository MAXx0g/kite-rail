import * as T from './vendor/three.module.min.js'
import { random } from './course.js'
import { paint } from './textures.js'

// Bake the far field once. A facade's bays, balconies, windows and roof
// furniture share the same storey spacing, including at the haze line.
export function cityBand(far) {
  const rng = random(far ? 711 : 817)
  const w = 3072,
    h = 640,
    baseline = 582
  const map = paint(w, h, (c) => {
    const fill = (color, x, y, a, b) => {
      c.fillStyle = color
      c.fillRect(x, y, a, b)
    }
    const line = (color, x, y, X, Y, width = 1) => {
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(X, Y)
      c.lineWidth = width
      c.strokeStyle = color
      c.stroke()
    }
    const stone = far ? '#5e455f' : '#30283f',
      lit = far ? '#955e68' : '#674451'
    const arch = (x, y, r, color) => {
      c.fillStyle = color
      c.beginPath()
      c.arc(x, y, r, Math.PI, 2 * Math.PI)
      c.fill()
      fill(color, x - r, y - 0.6, 2 * r, r * 1.6)
    }
    function pavilion(x, y, r) {
      fill(stone, x - r * 1.1, y - 1.4 * r, 2.2 * r, 1.4 * r)
      for (let i = -1; i <= 1; i++)
        arch(x + i * r * 0.62, y - r * 0.86, r * 0.22, i === 0 ? '#ffbc76' : '#b87359')
      fill(lit, x - r * 1.21, y - r * 1.65, 2.42 * r, r * 0.22)
      const top = y - r * 1.66
      c.beginPath()
      c.moveTo(x - r, top)
      c.bezierCurveTo(x - 1.33 * r, top - r * 0.89, x - r * 0.22, top - r, x, top - r * 1.55)
      c.bezierCurveTo(x + r * 0.22, top - r, x + 1.33 * r, top - r * 0.89, x + r, top)
      c.fillStyle = stone
      c.fill()
      line(lit, x, top - r * 1.38, x, top - r * 2.02, 1.4)
      fill(stone, x - 2, top - r * 1.5, 4, 3)
    }
    function tower(x, y, size) {
      for (let side of [-1, 1]) {
        line(stone, x + side * 4, y, x + side * 0.8, y - size)
        for (let j = 0; j < 6; j++)
          line(
            stone,
            x + side * (4 - j * 0.48),
            y - (size * j) / 6,
            x - side * (3.5 - j * 0.48),
            y - (size * (j + 1)) / 6,
          )
        fill(lit, x + side * 3 - 1, y - size * 0.87, 2, size * 0.24)
      }
      line(stone, x, y - size, x, y - size - 9)
    }
    function crane(x, y) {
      tower(x, y, 61)
      const top = y - 60
      for (let k = 0; k < 2; k++) line(stone, x - 18, top + k * 3, x + 72, top + k * 3)
      line(stone, x - 18, top, x, top - 16)
      line(stone, x, top - 16, x + 64, top)
      fill(stone, x - 17, top + 3, 12, 6)
      fill(stone, x, top - 5, 7, 7)
      line(stone, x + 55, top + 2, x + 55, top + 26)
    }
    for (let x = -32; x < w;) {
      const bay = far ? 6 : 9,
        floor = far ? 8 : 12
      const bays = 3 + Math.floor(7 * rng()),
        width = bays * bay
      const center = Math.abs(x + width / 2 - w * 0.5)
      const tall = Math.min(1, center / 540)
      const stories = Math.round((far ? 5 : 3) + rng() * (far ? 9 : 6) + tall * (far ? 20 : 10) * rng())
      const y = baseline - floor * stories
      const office = rng() < 0.24,
        side = x < w / 2 ? 1 : -1
      const base = c.createLinearGradient(x, y, x + width, y)
      base.addColorStop(0, stone)
      base.addColorStop(0.76, stone)
      base.addColorStop(1, lit)
      fill(base, x, y, width, stories * floor)
      fill(lit, x - 1, y - 2, width + 2, 2)
      fill('#241c343f', x + (side === 1 ? 0 : width * 0.78), y, width * 0.22, stories * floor)
      for (let j = 0; j < stories; j++) {
        const row = y + j * floor,
          occupancy = 0.04 + rng() * 0.44
        if (!office || j % 3 === 0) fill('#130e204d', x, row + floor - 2, width, 2)
        for (let i = 0; i < bays; i++) {
          const a = x + 1.3 + i * bay,
            b = row + 2.5,
            win = office ? bay - 1 : bay * 0.62
          const on = rng() < occupancy
          const color = on
            ? rng() < 0.23
              ? '#fff3da'
              : rng() < 0.48
                ? '#ffbe73'
                : '#e98d48'
            : '#1b1c2f'
          c.globalAlpha = on ? 0.38 + rng() * 0.62 : 0.4
          fill(color, a, b, win, floor * 0.48)
          if (on && rng() < 0.44) fill('#411d2490', a + 1, b, win * 0.38, floor * 0.48)
          c.globalAlpha = 1
          if (!office && i % 3 === 0) {
            fill('#241e32cc', a - 2, row + floor * 0.68, bay + 1, floor * 0.24)
            fill('#ffa56950', a - 2, row + floor * 0.68, bay + 1, 0.7)
          }
        }
      }
      const roof = x + width * 0.45
      if (rng() < 0.82) {
        fill(stone, roof - 6, y - 8, 16, 8)
        fill(lit, roof - 7, y - 9, 18, 1)
        fill(stone, x + 3, y - 5, width * 0.23, 5)
      }
      if (rng() < 0.5) {
        for (let s of [-3, 3]) fill(stone, roof + s, y - 14, 1.5, 10)
        fill(stone, roof - 5, y - 22, 10, 11)
        c.beginPath()
        c.ellipse(roof, y - 21, 5, 2, 0, 0, 7)
        c.fill()
        fill(lit, roof - 5, y - 19, 10, 1)
      }
      if (rng() < 0.17) tower(x + width * 0.83, y, 26 + 35 * rng())
      if (far && rng() < 0.09 && center > 200) crane(roof, y)
      x += width + (rng() - 0.68) * 10
    }
    if (far) {
      crane(1234, 471)
      crane(1956, 446)
    } else {
      for (const x of [480, 1615, 2420]) {
        const y = x === 1615 ? 512 : 445
        fill(stone, x - 40, y, 80, baseline - y)
        pavilion(x, y, x === 480 ? 21 : 15)
        for (const s of [-1, 1]) {
          fill(stone, x + s * 35 - 6, y - 13, 12, 26)
          pavilion(x + s * 35, y - 13, 6)
        }
        for (let j = y + 14; j < baseline - 4; j += 14) {
          fill(lit, x - 41, j - 6, 82, 1.4)
          for (let i = -3; i <= 3; i++)
            arch(x + i * 10, j, 3.3, rng() < 0.62 ? '#201c32' : i % 2 ? '#df864b' : '#ffdb99')
        }
      }
    }
    fill(stone, 0, baseline - 2, w, h - baseline + 2)
  })
  map.wrapT = T.ClampToEdgeWrapping
  return map
}

// A separate, alpha-cut bank atlas keeps the foliage edges fine without
// submitting a draw for every branch or palm frond.
export function trees() {
  const rng = random(714)
  return paint(2048, 256, (c) => {
    const twig = (x, y, X, Y, t, color) => {
      c.strokeStyle = color
      c.lineWidth = t
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(X, Y)
      c.stroke()
    }
    for (let i = 0; i < 68; i++) {
      const x = rng() * 2048,
        y = 128 + rng() * 88
      twig(x, 256, x - 4, y, 5, '#302034')
      for (let j = 0; j < 32; j++) {
        const a = rng() * 6.28,
          r = rng() * 47,
          u = x + r * Math.cos(a),
          v = y + r * 0.68 * Math.sin(a)
        c.fillStyle = j < 8 ? '#996050' : j % 2 ? '#2c2435' : '#35293b'
        c.beginPath()
        c.arc(u, v, 5 + 12 * rng(), 0, 6.284)
        c.fill()
        for (let k = 0; k < 14; k++)
          c.fillRect(u + rng() * 32 - 16, v + rng() * 26 - 13, 2 + rng() * 5, 2 + rng() * 3)
      }
    }
    for (let i = 0; i < 9; i++) {
      const x = 70 + i * 225 + rng() * 68,
        y = 48 + rng() * 86,
        s = rng() * 64 - 32
      twig(x + s, 256, x, y, 6, '#221a29')
      twig(x + s + 3, 256, x + 3, y, 1.2, '#b37251')
      const crown = 1.12 - rng() * 0.38
      for (let j = 0; j < 15; j++) {
        const dx = (j % 2 ? 1 : -1) * (18 + rng() * 72) * crown,
          dy = -26 + rng() * 92,
          curve = (42 + rng() * 125) * crown
        for (let k = 0; k < 32; k++) {
          const a = k / 32,
            u = x + dx * a,
            v = y + dy * a - curve * a * (1 - a)
          const b = a + 1 / 32
          twig(u, v, x + dx * b, y + dy * b - curve * b * (1 - b), 1.45, j % 4 ? '#281f31' : '#583341')
          const len = (0.4 + rng()) * Math.sin(a * 3.14)
          twig(
            u,
            v,
            u + dx * 0.186 * len,
            v + (10 + rng() * 10) * len,
            1.42,
            j % 4 ? '#281f31' : '#583341',
          )
        }
      }
    }
  })
}
