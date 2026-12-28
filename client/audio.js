import { musicPlayer, prepareScore } from './music.js'
// Nothing opens an AudioContext until
// unlock is called by a gesture. Engine and wind are persistent, gain-gated beds.
let ctx, noise, sfx, ambience, wind, motor, windFilter, drive
let enabled = 1,
  airEnabled = true,
  active = false
let pulse = -1,
  beat = -1,
  nextMix = 0,
  chain = 0,
  lastKite = -20
function gain(parent, volume) {
  const g = ctx.createGain()
  g.gain.value = volume
  g.connect(parent)
  return g
}
function ramp(param, value, tau = 0.04) {
  param.setTargetAtTime(value, ctx.currentTime, tau)
}
let score,
  music,
  scene = 'home',
  musicLevel = 0.62,
  pendingCheer = false
export function prepareMusic() {
  if (!music && !score) score = prepareScore()
}
export function soundtrack(next) {
  if (scene === next) return
  scene = next
  music?.update(scene, document.hidden ? 0 : musicLevel)
}
export function fanfare() {
  if (!musicLevel || document.hidden) return
  if (music) music.celebrate()
  else pendingCheer = true
}
export function levels(fx, air, track) {
  enabled = fx
  airEnabled = air
  musicLevel = track
  if (ctx) {
    ramp(sfx.gain, fx * 0.52)
    ramp(ambience.gain, air ? 0.47 : 0)
    music?.update(scene, document.hidden ? 0 : musicLevel)
  }
}
export function unlock() {
  if (!ctx) {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio) return
    try {
      ctx = new Audio({ latencyHint: 'interactive' })
    } catch {
      return
    }
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -10
    limiter.ratio.value = 6
    limiter.connect(ctx.destination)
    sfx = gain(limiter, enabled * 0.52)
    ambience = gain(limiter, airEnabled ? 0.47 : 0)
    prepareMusic()
    score.then((parts) => {
      music = musicPlayer(ctx, limiter, parts)
      score = null
      music.update(scene, document.hidden ? 0 : musicLevel)
      if (pendingCheer) fanfare()
      pendingCheer = false
    })
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    wind = gain(ambience, 0)
    motor = gain(sfx, 0)
    const windSource = ctx.createBufferSource()
    windSource.buffer = noise
    windSource.loop = true
    windFilter = ctx.createBiquadFilter()
    windFilter.type = 'bandpass'
    windFilter.Q.value = 0.7
    windSource.connect(windFilter)
    windFilter.connect(wind)
    windSource.start()
    drive = ctx.createOscillator()
    drive.type = 'triangle'
    drive.frequency.value = 114
    drive.connect(motor)
    drive.start()
  }
  if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {})
}
function note(a, b, len, vol, wave = 'sine', delay = 0, pan = 0, end = pan) {
  const t = ctx.currentTime + delay
  const p = ctx.createStereoPanner()
  p.pan.setValueAtTime(pan, t)
  p.pan.linearRampToValueAtTime(end, t + len)
  p.connect(sfx)
  const g = gain(p, 0)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(vol, t + Math.min(0.012, len * 0.21))
  g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  let source, pitch, filter
  if (wave === 'noise') {
    source = ctx.createBufferSource()
    source.buffer = noise
    filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 1.1
    source.connect(filter)
    filter.connect(g)
    pitch = filter.frequency
  } else {
    source = ctx.createOscillator()
    source.type = wave
    source.connect(g)
    pitch = source.frequency
  }
  pitch.setValueAtTime(a, t)
  pitch.exponentialRampToValueAtTime(b, t + len)
  source.onended = () => {
    source.disconnect()
    filter?.disconnect()
    g.disconnect()
    p.disconnect()
  }
  source.start(t)
  source.stop(t + len + 0.012)
}
function thump(level, side = 0) {
  note(144, 47, 0.16, level, 'sine', 0, side)
  note(1680, 380, 0.131, level * 0.68, 'noise', 0, side)
  note(4130, 1060, 0.09, level * 0.32, 'noise', 0.018, side)
}
export function sound(id, param = 0) {
  if (!ctx || !enabled || ctx.state === 'closed') return
  switch (id) {
    case 'coin':
      note(1150, 1820, 0.073, 0.055)
      note(2280, 2010, 0.1, 0.033, 'sine', 0.029)
      break
    case 'power':
      note(230, 1180, 0.24, 0.075, 'triangle')
      note(570, 1800, 0.29, 0.04, 'sine', 0.053)
      break
    case 'whistle':
      note(1610, 2230, 0.15, 0.105, 'sine')
      note(2180, 1750, 0.33, 0.098, 'sine', 0.135)
      note(2200, 1730, 0.29, 0.04, 'sine', 0.167)
      break
    case 'alert':
      note(2150, 2920, 0.22, 0.112, 'sine', 0, -0.44)
      note(2960, 2630, 0.23, 0.085, 'sine', 0.09, -0.33)
      note(92, 680, 0.65, 0.139, 'triangle', 0.05, -0.58, 0.2)
      note(320, 3100, 0.52, 0.31, 'noise', 0.12, -0.64, 0.42)
      note(601, 1190, 0.24, 0.115, 'triangle', 0.21, 0.31)
      break
    case 'gasp':
      note(620, 2020, 0.2, 0.28, 'noise')
      note(320, 572, 0.139, 0.048, 'sine')
      note(1850, 310, 0.37, 0.38, 'noise', 0.16, 0.5, -0.4)
      break
    case 'left':
    case 'right': {
      const d = id === 'left' ? -1 : 1
      note(664, 3700, 0.214, 0.46, 'noise', 0, -d * 0.25, d * 0.85)
      note(2470, 341, 0.16, 0.34, 'noise', 0.055, d * 0.64)
      note(244, 128, 0.1, 0.085, 'triangle', 0, d * 0.21)
      break
    }
    case 'trolley':
      for (const delay of [0, 0.32]) {
        note(208, 188, 0.38, 0.175, 'sawtooth', delay, param * 0.57)
        note(311, 283, 0.44, 0.24, 'triangle', delay, param * 0.57)
      }
      note(150, 730, 1.35, 0.32, 'noise', 0, param * 0.49)
      break
    case 'near':
      note(3800, 244, 0.242, 0.75, 'noise', 0, param * 0.95, -param * 0.63)
      note(1055, 335, 0.125, 0.064, 'sine', 0, param * 0.6)
      break
    case 'up':
      thump(0.31)
      note(170, 689, 0.29, 0.235, 'triangle')
      note(470, 3120, 0.38, 0.43, 'noise')
      break
    case 'step':
      thump(0.11, param * 0.22)
      break
    case 'land':
      thump(0.39)
      note(630, 198, 0.27, 0.32, 'triangle')
      break
    case 'slam':
      thump(0.65)
      note(84, 32, 0.37, 0.78)
      note(2780, 329, 0.38, 0.47, 'noise')
      break
    case 'down':
      note(2330, 295, 0.79, 0.61, 'noise')
      note(450, 63, 0.7, 0.29, 'noise')
      for (let i = 0; i < 7; i++)
        note(4200 + 210 * i, 1405, 0.083, 0.146, 'noise', 0.045 + i * 0.077, i % 2 ? 0.36 : -0.36)
      note(1690, 611, 0.46, 0.089, 'triangle', 0.046)
      break
    case 'kite': {
      chain = ctx.currentTime - lastKite < 3.8 ? (chain + 1) % 5 : 0
      lastKite = ctx.currentTime
      const f = [660, 741, 831, 988, 1109][chain]
      note(f, f, 0.42, 0.26)
      note(f * 2, f * 2, 0.46, 0.14, 'sine', 0.036, 0.3)
      note(f * 3, f * 3, 0.28, 0.07, 'sine', 0.08, -0.32)
      break
    }
    case 'hit':
      thump(0.83)
      note(108, 28, 0.43, 0.72)
      note(1850, 61, 0.39, 0.92, 'noise')
      note(341, 110, 0.21, 0.24, 'square', 0.042)
      note(2212, 1810, 0.64, 0.088, 'sine', 0.108)
      break
    case 'siren':
      note(469, 844, 0.39, 0.146 + param * 0.125, 'triangle', 0, -0.31, 0.32)
      note(844, 469, 0.44, 0.126 + param * 0.092, 'triangle', 0.26, 0.32, -0.31)
      break
    case 'clear':
      note(552, 552, 0.21, 0.19)
      note(826, 826, 0.39, 0.22, 'sine', 0.103)
      break
    case 'caught':
      note(371, 79, 0.46, 0.14, 'square')
      note(142, 54, 0.39, 0.35)
      break
    case 'duel':
      note(108, 111, 0.66, 0.21, 'sawtooth')
      note(164, 166, 0.57, 0.19, 'triangle', 0.04)
      note(93, 53, 0.41, 0.48, 'sine', 0.21)
      break
    case 'warning':
      note(211, 77, 0.72, 0.19, 'sawtooth')
      note(1024, 425, 0.48, 0.2, 'triangle', 0.135)
      break
    case 'pulse':
      note(92, 45, 0.21, 0.48)
      note(87, 50, 0.17, 0.35, 'sine', 0.18)
      break
    case 'count':
      note(410 + (3 - param) * 78, 410 + (3 - param) * 78, 0.22, 0.29)
      note(70, 45, 0.16, 0.24)
      break
    case 'go':
      note(774, 1032, 0.34, 0.34, 'triangle')
      note(1548, 1548, 0.25, 0.15)
      break
    case 'open':
      note(311, 745, 0.38, 0.2)
      note(931, 931, 0.18, 0.15, 'sine', 0.18)
      break
    case 'lock':
      note(753, 484, 0.26, 0.21, 'triangle')
      note(1090, 1090, 0.36, 0.16, 'sine', 0.13)
      break
    case 'switch':
      note(490, 1090, 0.21, 0.2, 'triangle', 0, param * 0.42)
      note(1331, 1331, 0.18, 0.085, 'sine', 0.07)
      break
    case 'click':
      note(812, 512, 0.06, 0.16)
      break
    case 'win':
      for (const f of [261.63, 392, 523.25, 659.26, 784]) note(f, f, 0.96, 0.19, 'triangle', 0.21)
      note(392, 523, 0.23, 0.27, 'triangle')
      note(784, 1046.5, 0.41, 0.19, 'triangle', 0.48)
      note(1690, 4370, 0.77, 0.2, 'noise', 0.2)
      break
  }
}
export function quiet() {
  if (!active) return
  active = false
  if (!ctx) return
  ramp(motor.gain, 0)
  ramp(wind.gain, 0)
}
export function resetSound() {
  quiet()
  chain = 0
  lastKite = -20
  beat = pulse = -1
  nextMix = 0
}
export function mix(speed, danger, sudden, closeness = 0) {
  if (!ctx || ctx.state !== 'running' || document.hidden) return
  const now = ctx.currentTime
  if (active && now < nextMix) return
  active = true
  nextMix = now + 0.06
  ramp(wind.gain, 0.096 + speed * 0.132, 0.22)
  ramp(windFilter.frequency, 287 + speed * 788, 0.21)
  ramp(motor.gain, danger ? 0.049 + 0.071 * closeness : 0, 0.1)
  ramp(drive.frequency, 133 + 101 * closeness + 9 * Math.sin(now * 13))
  if (danger && now >= pulse) {
    sound('siren', closeness)
    pulse = now + 2.1 - 0.97 * closeness
  }
  if (!danger) pulse = -1
  if (sudden && now >= beat) {
    sound('pulse')
    beat = now + 0.82
  }
}
