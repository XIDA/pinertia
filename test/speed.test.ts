// Pushed solids may not make a full table much slower. Only a comparison, because each computer has other times.
import assert from 'node:assert/strict'
import test from 'node:test'
import { timesOf } from './speed-scene.ts'

test('10 pushed solids between 32 balls and two flippers cost less than the balls themselves', () => {
  // 1.7 times as long when this was written.
  const without = timesOf(0, 32, 360)
  const together = timesOf(10, 32, 360)
  assert.ok(together.mean < 2.5 * without.mean, `${together.mean.toFixed(3)} ms and ${without.mean.toFixed(3)} ms`)
})
