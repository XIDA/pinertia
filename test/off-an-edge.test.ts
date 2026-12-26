// A ball that rolls off the end of a ramp or a floor falls from the moment in which it is over the edge, wherever in a step that is. So it lands where the
// formulas of a throw say.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Shape, XYZ } from '../src/index.ts'
import { open, R, solid } from './support.ts'

const G = 9.81
const HIGH = 100
const GROUND = solid(
  'floor',
  {
    is: 'floor',
    z: 0,
    outline: [
      [-100, -300],
      [100, -300],
      [100, 3000],
      [-100, 3000],
    ],
  },
  { grip: 0 },
)

/** From so far before the end (mm), a ball without grip slides up or down to it with `v` (m/s) at the end. Returns how far it lands from the place that the formulas give, in mm. */
function miss(shape: (cos: number, sin: number) => Shape, degrees: number, v: number, before: number): number {
  const angle = (degrees * Math.PI) / 180
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const physics = open([GROUND, solid('up', shape(cos, sin), { grip: 0 })], [0, 0, -G])
  const first = Math.sqrt(v * v + 2 * G * sin * (before / 1000))
  const above = R + 0.0005
  const at: XYZ = [0, -before * cos - above * sin, HIGH - before * sin + above * cos]
  physics.add({ at, velocity: [0, first * cos, first * sin] })
  for (let step = 0; step < 400; step++) {
    physics.step()
    const hit = physics.hits.find(({ solid }) => solid === 'floor')
    if (!hit) continue
    // Its middle falls from here to R above the floor.
    const [y, z] = [-R * sin, HIGH + R * cos - R]
    const time = (v * sin + Math.sqrt((v * sin) ** 2 + 2 * G * (z / 1000))) / G
    return hit.place[1] - (y + v * cos * time * 1000)
  }
  throw new Error('it never lands')
}

const road = (cos: number, sin: number): Shape => ({
  is: 'road',
  path: [
    [0, -200 * cos, HIGH - 200 * sin],
    [0, 0, HIGH],
  ],
  width: 60,
  side: 0,
})
const plate = (): Shape => ({
  is: 'floor',
  z: HIGH,
  outline: [
    [-60, -200],
    [60, -200],
    [60, 0],
    [-60, 0],
  ],
})

test('a ball that rolls off an edge lands where the formulas say', () => {
  const wrong: string[] = []
  for (const [name, shape, degrees, most] of [
    ['level road', road, 0, 0.7],
    ['floor', plate, 0, 0.7],
    ['down', road, -15, 0.5],
    ['up', road, 15, 0.9],
    ['steep', road, 35, 0.9],
  ] as const)
    for (const v of [0.8, 1.7, 3.3])
      for (let before = 30; before < 60; before += 1.7) {
        const far = miss(shape, degrees, v, before)
        if (Math.abs(far) > most) wrong.push(`${name}, ${v} m/s, from ${before.toFixed(1)} mm: ${far.toFixed(2)} mm`)
      }
  assert.deepEqual(wrong, [])
})
