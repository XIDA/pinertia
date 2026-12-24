// A ball that has left a flipper gets nothing more from it, also when the flipper reached its stop just then and falls much later.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { XY } from '../src/index.ts'
import { flipper, floor, open, R, run, SLOPE, state, STEP } from './support.ts'

const [PRESSED, LET_GO, SEEN] = [1, 20, 26]
/** Places of two balls on a flipper, the second one on the first, and their speed along it. */
const SCENES: readonly { balls: readonly XY[]; speed: number }[] = [
  { balls: [[48.65, 2.2], [35.36, 25.73]], speed: -0.61 }, // prettier-ignore
  { balls: [[39.05, 6.68], [53.32, 29.63]], speed: 0.15 }, // prettier-ignore
  { balls: [[50.53, 1.33], [30.22, 19.15]], speed: -0.86 }, // prettier-ignore
]

/** The first ball after the shot. Then it is more than 300 mm away from the flipper. */
function shoot({ balls, speed }: (typeof SCENES)[number], falls: boolean): XY {
  const physics = open([floor(), flipper('bat', 0, 0, 1, { tipSpeed: { up: 9, down: 4 }, tipWeight: 0.3 })], SLOPE, 2)
  const [first] = balls.map(([x, y]) => physics.add(state([x, y, R + 0.001], [speed, 0, 0])))
  for (let step = 0; step < SEEN; step++) {
    if (step === PRESSED) physics.power('bat', true)
    if (falls && step === LET_GO) physics.power('bat', false)
    physics.step()
  }
  const { vx, vy, x, y } = physics.balls.find(({ id }) => id === first)!
  physics.free()
  assert.ok(Math.hypot(x, y) > 300, 'the ball must be far away')
  return [vx, vy]
}

test('a flipper that falls does not push a ball that left it long ago', () => {
  for (const [i, scene] of SCENES.entries()) {
    const [falls, stays] = [shoot(scene, true), shoot(scene, false)]
    const change = Math.hypot(falls[0] - stays[0], falls[1] - stays[1])
    assert.ok(change < 1e-6, `scene ${i}: the ball far away changes its speed by ${change.toFixed(4)} m/s`)
  }
})

/** Another ball brakes the flipper 2 µs before its stop, and the tick of the motor ends less than 1 µs after it. So a few of these presses find the first ball still within 5 µm. */
test('a ball gets its last push at once, also when it is still very near when the flipper stops', () => {
  const [TICK, PULL, STOPPED] = [1 / 3840, 1.11, 7]
  for (let press = 2.64; press < 2.74; press += 0.001) {
    const physics = open([flipper('bat', 0, 0, 1, { tipSpeed: { up: 9, down: 4 } })], [0, -PULL, 0], 2)
    for (const [x, y] of [[50.53, 1.33], [30.22, 19.3057]]) physics.add(state([x!, y!, R + 0.001], [-0.86, 0, 0])) // prettier-ignore
    run(physics, 1)
    physics.power('bat', true, press * TICK)
    run(physics, STOPPED - 1)
    assert.equal(physics.moved('bat'), 25)
    const { vx, vy } = physics.balls[0]!
    physics.step()
    const later = physics.balls[0]!
    physics.free()
    // It touched the flipper, so gravity still owed it half of a step, see finishForces().
    const change = Math.hypot(later.vx - vx, later.vy - vy + PULL * STEP * 1.5)
    assert.ok(change < 1e-9, `press after ${press.toFixed(3)} ticks: a free ball changes its speed by ${change.toFixed(4)} m/s`)
  }
})
