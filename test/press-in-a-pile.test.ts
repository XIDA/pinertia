// A press cuts a step into two pieces. Balls that lie on each other must not feel how long the pieces are.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, XYZ } from '../src/index.ts'
import { RADIANS } from '../src/base/math.ts'
import { dice, flipper, floor, open, R, solid, state, STEP, wall } from './support.ts'

/** Half of the free width of a lane, the balls in it, and gravity. */
const PILES: readonly (readonly [half: number, balls: number, gravity: XYZ])[] = [
  [22, 3, [0, -1.11, -9.74]],
  [22, 4, [0, -1.11, -9.74]],
  [19, 6, [0, -1.11, -9.74]],
  [19, 8, [0, -3, -9.3]],
]

/** Balls that lie still on each other in a lane, and a flipper far away. */
function pile([half, balls, gravity]: (typeof PILES)[number]): World {
  const r = 3
  const [left, right] = [-half - r, half + r]
  const lane = [wall([[left, 0], [left, 500]], r), wall([[right, 0], [right, 500]], r), wall([[left, 0], [right, 0]], r)] // prettier-ignore
  const physics = open([floor(), solid('lane', lane, { bounce: 0.5, grip: 0.2 }), flipper('far', 900, 0, 1)], gravity, balls)
  for (let i = 0; i < balls; i++) physics.add(state([(i % 2 ? 1 : -1) * (half - R - 0.01), 20 + i * 27.2, R]))
  for (let i = 0; i < 900; i++) physics.step()
  return physics
}

test('balls that lie on each other stay where they are when a press cuts a step anywhere', () => {
  for (const about of PILES) {
    const physics = pile(about)
    const still = physics.save()
    const [, balls] = about
    for (const after of [2e-9, 1e-7, 1e-5, 1e-4, 1e-3, STEP / 2, STEP - 1e-4, STEP - 1e-6, STEP - 2e-9]) {
      physics.load(still)
      for (let i = 0; i < 40; i++) {
        if (i % 10 === 0) physics.power('far', i % 20 === 0, after)
        physics.step()
        const most = Math.max(...physics.balls.map(({ vx, vy, vz }) => Math.hypot(vx, vy, vz)))
        assert.ok(most < 1e-3, `${balls} balls, step ${i}, a press after ${after} s: ${most.toFixed(4)} m/s`)
      }
    }
  }
})

/** In J for each kg. Gravity of a whole step is in the speed from its start, so half of it does not count yet. */
const energyOf = ({ balls, gravity: [gx, gy, gz] }: World): number =>
  balls.reduce((sum, { x, y, z, vx, vy, vz, sx, sy, sz }) => {
    const [ux, uy, uz] = [vx + (gx * STEP) / 2, vy + (gy * STEP) / 2, vz + (gz * STEP) / 2]
    const turning = (0.4 * ((R / 1000) * RADIANS) ** 2 * (sx * sx + sy * sy + sz * sz)) / 2
    return sum + (ux * ux + uy * uy + uz * uz) / 2 + turning - (gx * x + gy * y + gz * z) / 1000
  }, 0)

test('a pile that falls into a lane gets no speed from the presses that cut its steps', () => {
  const d = dice(4)
  let [low, holds] = [Infinity, 0]
  for (let scene = 0; scene < 12; scene++) {
    const balls = d.pick([3, 5, 8])
    const half = R + d.between(0.05, 6)
    const lane = [wall([[-half - 3, 0], [-half - 3, 500]], 3), wall([[half + 3, 0], [half + 3, 500]], 3), wall([[-half, 0], [half, 0]], 3)] // prettier-ignore
    const physics = open(
      [floor(), solid('lane', lane, { bounce: d.pick([0.3, 0.8]), grip: d.pick([0, 0.3]) }), flipper('far', 900, 0, 1)],
      [0, -1.11, -9.74],
      balls,
    )
    for (let i = 0; i < balls; i++) physics.add(state([d.between(R - half, half - R), 20 + i * 27.6, R]))
    low = energyOf(physics)
    for (let k = 0; k < 480; k++) {
      if (k % 2 === 0)
        physics.power('far', k % 4 === 0, d.pick([d.between(1e-9, 1e-6), STEP - d.between(1e-9, 1e-6), d.between(0, STEP)]))
      physics.step()
      const energy = energyOf(physics)
      assert.ok(energy < low + 0.002, `scene ${scene}, step ${k}: ${(energy - low).toFixed(4)} J/kg from nothing`)
      low = Math.min(low, energy)
      if (physics.strained) holds++
    }
  }
  assert.equal(holds, 0)
})
