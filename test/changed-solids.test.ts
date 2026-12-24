// A save and solids that are not the same any more. A last digit is no change.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid, World } from '../src/index.ts'
import { open, post, R, solid, state } from './support.ts'

test('a table whose numbers differ by the last digit is the same table', () => {
  const bits = new Float64Array(1)
  const whole = new BigInt64Array(bits.buffer)
  const beside = (value: number, by: bigint): number => {
    if (value === 0) return 0
    bits[0] = value
    whole[0]! += by
    return bits[0]
  }
  const ring = (by: bigint): Solid[] =>
    Array.from({ length: 360 }, (_, i) => {
      const [x, y] = [300 * Math.cos((i * Math.PI) / 180), 300 * Math.sin((i * Math.PI) / 180)]
      return solid(`pin ${i}`, post(beside(x, by), beside(y, by)))
    })
  const world = open(ring(0n))
  world.add(state([0, 0, R], [1, 0, 0]))
  const saved = world.save()
  for (const by of [1n, -1n, 4n]) open(ring(by)).load(saved)
  // 300 x sin(180 degrees) is not 0, and in another browser it is another number of this size.
  assert.notEqual(300 * Math.sin(Math.PI), 0)
  const line = (y: number): World => open([solid('pin', post(-300, y))])
  for (const y of [0, -0, 1e-14, -7e-14]) line(y).load(line(300 * Math.sin(Math.PI)).save())
  // On a border of the rounding, the last digit still counts.
  const border = 1 + 2 ** -24
  assert.throws(() => line(beside(border, 1n)).load(line(beside(border, -1n)).save()), { code: 'wrong-save' })
  assert.throws(() => line(100.0001).load(line(100).save()), { code: 'wrong-save' })
})
