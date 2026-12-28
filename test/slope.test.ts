// `slope` gives the gravity of a table that leans, and `sin` and `cos` help to place what stands on it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { cos, createWorld, sin, slope } from '../src/index.ts'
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

test('the sine and cosine of any angle are right, also after many turns, and something else is refused', () => {
  for (const angle of [0, 1, 30, 45, 90, 123.456, 359.9, -17, -270, 100_000.25, 1e20, 1.7000000000000002e71]) {
    const inTurn = ((angle % 360) * Math.PI) / 180
    assert.ok(Math.abs(sin(angle) - Math.sin(inTurn)) < 1e-15, `the sine of ${angle} is ${sin(angle)}`)
    assert.ok(Math.abs(cos(angle) - Math.cos(inTurn)) < 1e-15, `the cosine of ${angle} is ${cos(angle)}`)
  }
  assert.ok(cos(90) === 0 && sin(180) === 0 && sin(3600) === 0)
  for (const wrong of [NaN, Infinity, -Infinity, 1e78, null, undefined, '30', 1n, Object.create(null)]) {
    assert.throws(() => sin(wrong as number), { code: 'bad-input' })
    assert.throws(() => cos(wrong as number), { code: 'bad-input' })
  }
})
