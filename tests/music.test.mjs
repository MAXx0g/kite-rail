import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compose, musicPlayer } from '../client/music.js'

const pcm = compose()
test('festival parts are audible, bar-aligned and leave output headroom', () => {
  const rate = 24024
  assert.equal(pcm.home.length, (8 * 4 * 60 * rate) / 104)
  assert.equal(pcm.run.length, (16 * 4 * 60 * rate) / 132)
  assert.equal(pcm.lift.length, pcm.run.length)
  for (const samples of Object.values(pcm)) {
    let energy = 0
    for (const value of samples) energy += value * value
    assert.ok(energy / samples.length > 0.0003)
  }
  let peak = 0
  for (let i = 0; i < pcm.run.length; i++)
    peak = Math.max(peak, Math.abs(0.79 * pcm.run[i] + 0.92 * pcm.lift[i]))
  assert.ok(peak < 1)
  // The second eight bars carry a different melody and harmony.
  const half = pcm.run.length / 2
  assert.notDeepEqual(pcm.run.subarray(0, half), pcm.run.subarray(half))
})

test('the chase shares the run clock and the mixer only ramps on transitions', () => {
  const starts = [],
    gains = []
  let ramps = 0
  const ctx = {
    currentTime: 43,
    createGain() {
      const gain = {
        value: 0,
        setTargetAtTime(value) {
          this.value = value
          ramps++
        },
      }
      gains.push(gain)
      return { gain, connect() {} }
    },
    createBuffer: (_, size) => ({ getChannelData: () => new Float32Array(size) }),
    createBufferSource: () => ({
      connect() {},
      start(t) {
        starts.push(t)
      },
      stop() {},
    }),
  }
  const mix = musicPlayer(ctx, {}, pcm)
  assert.deepEqual(starts, [43.02, 43.02, 43.02])
  const [master, lobby, run, lift] = gains
  mix.update('home', 0.6)
  assert.ok(lobby.value > 0 && run.value === 0)
  mix.update('run', 0.6)
  assert.ok(run.value > 0.5 && lobby.value === 0 && lift.value === 0)
  mix.update('chase', 0.6)
  assert.ok(lift.value > 0.5)
  const before = ramps
  for (let i = 0; i < 600; i++) mix.update('chase', 0.6)
  assert.equal(ramps, before)
  mix.update('duck', 0.6)
  assert.ok(run.value < 0.2 && lift.value === 0)
  mix.update('result', 0)
  mix.celebrate()
  assert.equal(master.value, 0)
  assert.equal(starts.length, 3)
  mix.update('result', 0.7)
  mix.celebrate()
  assert.equal(starts.length, 4)
})
