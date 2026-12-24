// The distance to a long road: right at each point, and the same bits whatever was asked before, because a saved game must go on equally.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Shape, XYZ } from '../src/index.ts'
import { distanceTo } from '../src/world/distance.ts'
import { reference } from '../src/testing/reference.ts'
import { dice, near } from './support.ts'

test('the distance to a long road is exact, and does not depend on the question before', () => {
  const d = dice(6)
  const path = Array.from({ length: 40 }, (_, i): XYZ => [150 * Math.cos(i / 4), i * 15, 60 + 50 * Math.sin(i / 3)])
  const road: Shape = { is: 'road', path, width: 32, side: 12 }
  const exact = reference(road)
  const points = Array.from({ length: 400 }, (_, i): XYZ => {
    const [x, y, z] = path[i % path.length]!
    const far = i % 3 === 0 ? 400 : 30
    return [x + d.between(-far, far), y + d.between(-far, far), z + d.between(-far, far)]
  })
  const [forward, backward] = [distanceTo([road]), distanceTo([road])]
  const first = points.map((point) => forward(point))
  const second = points.toReversed().map((point) => backward(point))
  assert.deepEqual(second.toReversed(), first)
  for (const [i, point] of points.entries())
    assert.ok(near(first[i]!, exact(point), 1e-6), `${first[i]} instead of ${exact(point)} mm`)
})
