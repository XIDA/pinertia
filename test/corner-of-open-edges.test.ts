// Tests that a ball which slides along the corner between two open edges of a road never gets into the road.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { XYZ } from '../src/index.ts'
import { open, solid } from './support.ts'
import { Watch } from '../src/testing/watch.ts'

const PATH: XYZ[] = [
  [-87.48789131641388, 80.87461958639324, 90],
  [-87.59257493587076, 119.88396483740108, 89.45294686546549],
  [-87.82987793214211, 156.41278220392286, 88.06274903845042],
  [-88.14927761707521, 221.15869820696906, 85.14529613871127],
  [-88.42931382948687, 259.24157846150155, 78.57247488386929],
  [-88.42469134510081, 285.91675445330065, 76.72002637060359],
  [-87.6847399039043, 354.50431920178687, 75.03013652004302],
  [-86.48449442981736, 414.36630056716285, 73.53460232401267],
  [-85.98144583162917, 460.39787582445507, 67.11013747472316],
]

test('a ball at the corner between two open edges stays outside', () => {
  const road = solid('road', { is: 'road', path: PATH, width: 9.608363669365644, side: 0 })
  const physics = open([road], [0, 0, 0], 1)
  physics.add({
    at: [-81.36958710833584, 354.76497624977134, 88.44111165107219],
    velocity: [-0.15144602335365884, -10.045760536483536, 0.24534528410080908],
    spin: [0, 0, 0],
  })
  // Watch itself may not stop at the first fault: the depth is the answer.
  const watch = new Watch(physics, { deep: 1e9 })
  for (let i = 0; i < 5; i++) watch.step()
  assert.ok(watch.deepest <= 0.0105, `the ball was ${watch.deepest} mm in the road`)
})
