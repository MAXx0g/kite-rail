// Festival score. 24,024 Hz gives integer sixteenths at both tempos.
// Bake each part once. The audio clock loops the run and chase parts together
// without timers, frame callbacks or new nodes on individual beats.
// Keep the synthesizer self-contained so it can also run in the file://
// build's short-lived worker without loading a second script.
export function compose() {
  const rate = 24024,
    tau = 2 * Math.PI
  const runTempo = 132
  const lobbyTempo = 104
  const notes = new Map()
  function voice(kind, pitch = 0) {
    const key = kind + pitch
    if (notes.has(key)) return notes.get(key)
    const span = {
      wood: 0.48,
      reed: 0.44,
      bass: 0.31,
      bell: 0.42,
      kick: 0.25,
      clap: 0.19,
      hat: 0.084,
      low: 0.32,
      high: 0.16,
      brass: 0.56,
    }[kind]
    const wave = new Float32Array(Math.round(rate * span))
    const hz = 440 * 2 ** ((pitch - 69) / 12)
    let seed = 29,
      prev = 0
    for (let i = 0; i < wave.length; i++) {
      const t = i / rate,
        a = tau * hz * t
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const noise = seed / 2147483648 - 1,
        bright = noise - prev
      prev = noise
      const { sin, exp } = Math
      let y
      switch (kind) {
        case 'wood':
          y = (sin(a) + 0.46 * sin(4.03 * a) * exp(-32 * t) + 0.18 * sin(2 * a)) * exp(-10 * t)
          break
        case 'bell':
          y = sin(a + 1.4 * sin(2 * a) * exp(-24 * t)) * exp(-12 * t)
          break
        case 'reed': {
          const b = a + 0.12 * sin(tau * 5 * t) - 1.5 * (1 - exp(-95 * t))
          y = (sin(b) + 0.38 * sin(2 * b) + 0.21 * sin(3 * b) + 0.12 * sin(4.006 * b)) * exp(-6.5 * t)
          break
        }
        case 'bass':
          y =
            (sin(a) + 0.54 * sin(2 * a) + 0.24 * sin(3 * a) * exp(-8 * t) + 0.15 * sin(4 * a)) *
            exp(-6 * t)
          break
        case 'brass':
          y = (sin(a) + 0.44 * sin(2.004 * a) + 0.24 * sin(3 * a)) * exp(-4 * t)
          break
        case 'kick':
          y =
            (sin(tau * (53 * t + 0.99 * (1 - exp(-134 * t)))) + 0.27 * noise * exp(-160 * t)) *
            exp(-16 * t)
          break
        case 'hat':
          y = bright * exp(-57 * t)
          break
        case 'clap':
          y = (0.55 * noise + 0.32 * bright) * exp(-23 * t) + 0.28 * sin(tau * 188 * t) * exp(-32 * t)
          if (t < 0.028) y *= 0.55 + 0.45 * sin(tau * 83 * t)
          break
        default: {
          const low = kind === 'low'
          const b = tau * ((low ? 128 : 294) * t + (low ? 0.62 : 0.28) * (1 - exp(-68 * t)))
          y = (sin(b) + 0.38 * sin(1.49 * b) + 0.39 * noise * exp(-70 * t)) * exp(-(low ? 15 : 28) * t)
        }
      }
      wave[i] =
        y *
        Math.min(1, i / (kind === 'brass' ? 300 : kind === 'reed' ? 102 : 36), (wave.length - i) / 640)
    }
    notes.set(key, wave)
    return wave
  }
  function part(tempo, bars, loop = true) {
    const step = (rate * 15) / tempo
    const data = new Float32Array(step * 16 * bars)
    function play(at, kind, pitch, gain, length = 8) {
      const sample = voice(kind, pitch)
      const start = Math.round(at * step)
      const n = Math.min(sample.length, Math.round(length * step))
      for (let i = 0, j = start; i < n; i++, j++) {
        if (j >= data.length) {
          if (!loop) break
          j = 0
        }
        data[j] += sample[i] * gain * Math.min(1, (n - i) / 240)
      }
    }
    return { data, play }
  }

  // Each bar contains the sixteenth offset and MIDI pitch of a lead note.
  // A rising question, a lower answer, then an octave lift and a four-bar return.
  const hook = [
    [0, 74, 3, 77, 5, 81, 7, 79, 10, 77, 12, 74, 15, 72],
    [1, 74, 4, 77, 6, 79, 9, 81, 12, 77],
    [0, 70, 2, 74, 5, 77, 8, 81, 11, 79, 13, 77],
    [0, 76, 3, 79, 6, 74, 10, 72, 13, 69, 14, 72],
    [0, 74, 3, 77, 5, 81, 7, 79, 10, 77, 12, 81, 14, 84],
    [1, 86, 4, 84, 6, 81, 8, 79, 11, 77, 14, 74],
    [0, 72, 3, 76, 6, 79, 9, 76, 11, 74, 14, 72],
    [0, 69, 4, 73, 7, 76, 10, 81, 14, 79, 15, 76],
    [0, 79, 2, 81, 4, 82, 7, 86, 10, 82, 13, 81],
    [0, 77, 3, 79, 6, 81, 10, 74, 12, 77],
    [1, 76, 4, 79, 7, 84, 9, 82, 12, 79, 15, 76],
    [2, 77, 4, 81, 7, 84, 11, 81, 14, 77],
    [0, 82, 4, 81, 6, 77, 9, 74, 12, 77, 14, 79],
    [0, 81, 3, 77, 6, 74, 8, 72, 11, 74, 14, 77],
    [0, 79, 2, 76, 5, 72, 8, 76, 10, 79, 13, 82],
    [0, 81, 3, 76, 6, 73, 10, 69, 12, 72, 14, 73],
  ]
  const harmony = {
    d: [38, 62, 65, 69, 72],
    b: [34, 62, 65, 70, 69],
    c: [36, 60, 64, 67, 74],
    g: [31, 58, 62, 67, 69],
    a: [33, 61, 64, 69, 67],
    f: [41, 60, 65, 69, 72],
  }
  const home = part(lobbyTempo, 8),
    run = part(runTempo, 16),
    lift = part(runTempo, 16)
  for (let bar = 0; bar < 16; bar++) {
    const at = bar * 16,
      turn = bar % 4 === 3
    const [root, ...chord] = harmony['dgbcdgcagdcfbdca'[bar]]
    const hit = (slot, kind, amp) => run.play(at + slot, kind, 0, amp)
    for (const slot of turn ? [0, 4, 8, 11] : [0, 4, 8, 12]) hit(slot, 'kick', 0.37)
    for (const slot of [4, 12]) hit(slot, 'clap', 0.235)
    for (let i = 0; i < 16; i += 2) hit(i, 'hat', i % 4 ? 0.11 : 0.043)
    for (const slot of [0, 7, 10]) hit(slot, 'low', 0.135)
    for (const slot of turn ? [3, 6, 9, 12, 13.5, 14, 15] : [3, 6, 11, 14]) hit(slot, 'high', 0.133)
    for (const [slot, interval, duration] of [
      [0, 0, 2.7],
      [3, 12, 1],
      [6, 7, 1.7],
      [8, 0, 2.5],
      [11, 12, 1.2],
      [14, 7, 1.6],
    ])
      run.play(at + slot, 'bass', root + interval, 0.215, duration)
    for (const slot of [2, 10, 14])
      for (const pitch of chord) run.play(at + slot, 'wood', pitch, 0.055, 1.55)
    const line = hook[bar]
    for (let i = 0; i < line.length; i += 2) {
      const duration = (line[i + 2] ?? 16) - line[i]
      run.play(at + line[i], 'reed', line[i + 1], 0.18, duration * 0.9)
      run.play(at + line[i] + 3, 'bell', line[i + 1], 0.042, 1.85)
    }
    for (let j = 0; j < 16; j++) {
      if (j % 2) lift.play(at + j, 'hat', 0, 0.062)
      if (j % 4 !== 0) lift.play(at + j, 'bell', chord[[0, 2, 1, 3, 2, 1, 0, 1][j % 8]] + 12, 0.079, 1.5)
      if ([5, 9, 13, 15].includes(j)) lift.play(at + j, 'high', 0, 0.105)
    }
    if (bar >= 8) continue
    const [base, ...pad] = harmony['dfgcdbga'[bar]]
    for (let j = 0; j < 8; j++)
      home.play(at + j * 2 + (j % 2 ? 0.16 : 0), 'hat', 0, j % 2 ? 0.075 : 0.034)
    for (const j of [0, 6, 10]) home.play(at + j, 'low', 0, 0.21)
    for (const j of [4, 12]) home.play(at + j + 0.1, 'clap', 0, 0.142)
    for (const j of turn ? [3, 7, 11, 13, 14, 15] : [3, 7, 14]) home.play(at + j + 0.16, 'high', 0, 0.12)
    for (const [slot, offset] of [
      [0, 0],
      [5.15, 12],
      [8, 0],
      [11.15, 7],
      [14, 12],
    ])
      home.play(at + slot, 'bass', base + offset, 0.18, slot % 8 ? 1.5 : 3.1)
    for (const slot of [2, 10]) for (const pitch of pad) home.play(at + slot, 'bell', pitch, 0.07)
    const motif = [
      [0, 2, 3, 1, 2, 0],
      [1, 3, 2, 0, 1, 2],
      [3, 2, 0, 1, 3, 2],
      [2, 1, 0, 2, 1, 0],
    ][bar % 4]
    const rhythm = bar % 2 ? [1.16, 4, 6, 9.16, 11.16, 14] : [0, 3.16, 6, 8, 10, 13.16]
    rhythm.forEach((slot, j) => {
      const pitch = pad[motif[j]] + (bar >= 4 && j === 1 ? 12 : 0)
      home.play(at + slot, 'wood', pitch + 12, 0.24)
      home.play(at + slot + 3, 'bell', pitch + 12, 0.044)
    })
  }
  const cheer = part(runTempo, 1, false)
  for (const [i, pitch] of [74, 77, 81, 84, 86].entries()) {
    cheer.play(i * 2, 'brass', pitch, 0.195, i === 4 ? 5 : 1.8)
    cheer.play(i * 2, 'wood', pitch - 12, 0.14)
    cheer.play(i * 2, 'high', 0, 0.12)
  }
  for (const pitch of [62, 65, 69]) cheer.play(8, 'brass', pitch, 0.095)
  return { home: home.data, run: run.data, lift: lift.data, cheer: cheer.data }
}

export function prepareScore() {
  return new Promise((resolve) => {
    let url, worker
    function dispose() {
      worker?.terminate()
      if (url) URL.revokeObjectURL(url)
    }
    function fallback() {
      dispose()
      resolve(compose())
    }
    try {
      // Production embeds a separately compiled worker. The obfuscator's
      // string table lives outside compose() and cannot travel via toString.
      const script =
        typeof __SCORE_WORKER__ === 'string'
          ? __SCORE_WORKER__
          : 'const pcm=(' +
            compose.toString() +
            ')();postMessage(pcm,Object.values(pcm).map(p=>p.buffer))'
      url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }))
      worker = new Worker(url)
      worker.onmessage = (e) => {
        dispose()
        resolve(e.data)
      }
      worker.onerror = (e) => {
        e.preventDefault()
        fallback()
      }
    } catch {
      fallback()
    }
  })
}

export function musicPlayer(ctx, output, parts) {
  const master = ctx.createGain()
  master.gain.value = 0
  master.connect(output)
  const create = (pcm) => {
    const b = ctx.createBuffer(1, pcm.length, 24024)
    b.getChannelData(0).set(pcm)
    return b
  }
  const buses = {}
  const start = ctx.currentTime + 0.02
  for (const id of ['home', 'run', 'lift']) {
    const gain = ctx.createGain(),
      source = ctx.createBufferSource()
    gain.gain.value = 0
    gain.connect(master)
    buses[id] = gain.gain
    source.buffer = create(parts[id])
    source.loop = true
    source.connect(gain)
    source.start(start)
  }
  const win = create(parts.cheer)
  let last = '',
    volume = -1,
    fan = null
  return {
    update(scene, level) {
      if (level !== volume) {
        volume = level
        master.gain.setTargetAtTime(level, ctx.currentTime, 0.018)
      }
      if (last === scene) return
      last = scene
      const t = ctx.currentTime,
        home = scene === 'home' || scene === 'result'
      buses.home.setTargetAtTime(home ? (scene === 'result' ? 0.47 : 0.9) : 0, t, 0.105)
      buses.run.setTargetAtTime(home ? 0 : scene === 'duck' ? 0.15 : 0.79, t, 0.087)
      buses.lift.setTargetAtTime(scene === 'chase' ? 0.92 : 0, t, 0.062)
    },
    celebrate() {
      if (!volume) return
      fan?.stop()
      fan = ctx.createBufferSource()
      fan.buffer = win
      fan.connect(master)
      fan.start()
    },
  }
}
