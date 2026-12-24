// The distance to a long road: right at each point, and the same bits whatever was asked before, because a saved game must go on equally.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Shape, XYZ } from '../src/index.ts'
import { distancesTo, distanceTo } from '../src/world/distance.ts'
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

test('the distance to a road with bends does not depend on the question before', () => {
  const d = dice(7)
  // Its walls are screws, and one of them has two halves.
  const pieces = [{ go: 80 }, { up: 360, radius: 60, shift: 50, width: 30 }, { up: -90, radius: 90 }, { go: 40 }]
  const road: Shape = { is: 'road', at: [0, 0, 0], angle: 30, width: 40, side: 15, pieces }
  const used = distancesTo([road])
  let point: XYZ = [60, 40, 50]
  for (let i = 0; i < 3000; i++) {
    const step = d.pick([1e-4, 0.01, 1, 10, 80])
    point = i % 50 === 0 ? [d.between(-50, 250), d.between(-50, 200), d.between(-80, 150)] : [point[0] + d.between(-step, step), point[1] + d.between(-step, step), point[2] + d.between(-step, step)] // prettier-ignore
    assert.deepEqual(used.map((distance) => distance(point)), distancesTo([road]).map((distance) => distance(point)), `${point}`) // prettier-ignore
  }
})
