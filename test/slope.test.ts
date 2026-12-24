// `slope` gives the gravity of a table that leans.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, slope } from '../src/index.ts'
import { near } from './support.ts'

test('a level floor has the gravity of a new world, and a slope has its share up the table', () => {
  assert.deepEqual(slope(0), createWorld().gravity)
  assert.deepEqual(slope(90), [0, -9.81, 0])
  // Never other bits than these, or recordings do not fit any more.
  assert.deepEqual(slope(6.5), [0, -1.110523527063165, -9.746939904187323])
  for (let degrees = -90; degrees <= 90; degrees += 0.25) {
    const [x, y, z] = slope(degrees)
    const angle = (degrees * Math.PI) / 180
    assert.ok(x === 0 && near(y, -9.81 * Math.sin(angle), 1e-14) && near(z, -9.81 * Math.cos(angle), 1e-14), `${degrees}`)
  }
})

test('a slope that is no number is an error', () => {
  for (const wrong of [NaN, Infinity, undefined])
    assert.throws(() => slope(wrong as number), /^PinertiaError: slope: it is [^\n]+\nFix: /)
  assert.throws(() => slope('6.5' as never), /^PinertiaError: slope: it got the text "6\.5"\.\nFix: give a number without quotes/)
})
