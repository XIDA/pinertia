// Balls lean on the upper side of a crate on a slope: if its brake holds them, it stands still, and if not, it slides as fast as it must.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, XYZ } from '../src/index.ts'
import { box, pushed } from './pushed-shapes.ts'
import { floor, near, open, R, run, solid, state, wall } from './support.ts'

const WEIGHT = 3
const SECOND = 240
/** Down the table and into it, for a table of 6.5 degrees and one that is three times as steep. */
const slopeOf = (degrees: number): XYZ => [
  0,
  -9.81 * Math.sin((degrees * Math.PI) / 180),
  -9.81 * Math.cos((degrees * Math.PI) / 180),
]

/** `share` 1: the brake is just as strong as the pull of all balls together. Smooth walls beside them take no weight. */
function lean(balls: number, slope: XYZ, share: number, crates = 1): World {
  const holds = (balls * -slope[1]) / (crates * WEIGHT * -slope[2])
  const sides = solid('sides', [wall([[-37, -900], [-37, 600]], 5), wall([[37, -900], [37, 600]], 5)], { grip: 0 }) // prettier-ignore
  // One below the other, and each touches the next one.
  const row = Array.from({ length: crates }, (_, i) =>
    pushed(i ? `crate${i}` : 'crate', [0, -50.001 * i], box(-20, -20, 20, 20), {
      weight: WEIGHT,
      brake: holds * share,
      more: { grip: 0 },
    }),
  )
  const physics = open([floor(-900, -900, 900, 900), sides, ...row], slope, balls)
  for (let i = 0; i < balls; i++) {
    const row = Math.floor(i / 2)
    // Not straight above each other: such a tower stands for seconds, and then a ball falls on the crate.
    physics.add(state([(i % 2 ? 14 : -14) + (row % 2) * 4, 25 + R + 0.01 + row * (2 * R + 1), R]))
  }
  run(physics, 2 * SECOND)
  return physics
}

const isMoving = ({ balls }: World): boolean => balls.some(({ vx, vy, vz }) => Math.hypot(vx, vy, vz) > 1e-6)

for (const degrees of [6.5, 19.5])
  for (const balls of [1, 3, 6])
    for (const [crates, share] of [
      [1, 1.1],
      [3, 1.1],
      [5, 1.1],
      [3, 3.3],
    ] as const)
      // prettier-ignore
      test(`${balls} balls do not move a row of ${crates} whose brakes together are ${share} times as strong, at ${degrees} degrees`, () => {
        const physics = lean(balls, slopeOf(degrees), share, crates)
        for (let i = 0; isMoving(physics); i++) {
          assert.ok(i < 10 * SECOND, 'the balls never come to rest')
          physics.step()
        }
        const from = physics.where('crate').at[1]
        run(physics, 10 * SECOND)
        const way = from - physics.where('crate').at[1]
        assert.ok(near(way, 0, 0.01), `it went down by ${way} mm in 10 s, with balls at rest`)
      })

test('a brake that is too weak lets it slide as fast as the textbook says', () => {
  for (const [degrees, share] of [
    [6.5, 0],
    [6.5, 0.5],
    [19.5, 0.9],
  ] as const) {
    const slope = slopeOf(degrees)
    const physics = lean(1, slope, share)
    const from = physics.where('crate').velocity[1]
    run(physics, SECOND / 2)
    const got = (from - physics.where('crate').velocity[1]) * 2
    // A ball that rolls is as slow to start as 1.4 balls that slide.
    const right = (-slope[1] * (1 - share)) / (1.4 + WEIGHT)
    assert.ok(near(got, right, 0.02 * right), `${got} m/s² instead of ${right}, brake ${share}`)
  }
})
