// The same press, once earlier and once later by a rounding of its time: the shot is the same, whatever the ball does in this moment.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import { floor, open, R, solid, state, STEP, wall } from './support.ts'

/** Far above the flipper. */
const LINE = 440
const ROUNDING = 3e-15

/** A ball rolls down a lane to a flipper. Where it goes over from one to the other, it hops by less than 0.001 mm. */
function table(x: number): World {
  const lane = solid('lane', wall([[-252, 262], [-244, 232], [-110, 116]], 5, 0, 22), { bounce: 0.3 }) // prettier-ignore
  const bat = solid('bat', { is: 'wall', path: [[-100, 100], [-30, 100]], thick: 18, thickEnd: 12, bottom: 3, top: 24 }, { grip: 0.4, motion: { is: 'hinge', at: [-100, 100, 0], stops: [-25, 25], tipSpeed: { up: 8, down: 4 }, tipWeight: 0.2 } }) // prettier-ignore
  const physics = open([{ ...floor(), bounce: 0.3 }, lane, bat], [0, -1.11, -9.75])
  physics.add(state([x, 243 - (215 + x) * 0.8657, R]))
  return physics
}

/** Where the ball crosses the line after a press at this time. */
function shot(x: number, press: number, rounding: number): number {
  const physics = table(x)
  const step = Math.floor(press / STEP)
  for (let k = 0; k < step + 200; k++) {
    if (k === step) physics.power('bat', true, press - step * STEP + rounding)
    const before = physics.balls[0]!
    physics.step()
    const now = physics.balls[0]!
    if (now.y > LINE && before.y <= LINE) return before.x + ((LINE - before.y) * now.vx) / now.vy
  }
  assert.fail('no shot')
}

/** The step in which the ball touches the flipper first. */
function arrival(x: number): number {
  const physics = table(x)
  for (let k = 0; k < 400; k++) {
    physics.step()
    if (physics.touching(1).includes('bat')) return k
  }
  assert.fail('it does not come')
}

test('a rounding of the time of a press changes the shot only by a rounding', () => {
  let shots = 0
  // About 27 steps after the first touch, it lies on the flipper and the floor, and the hop ends.
  for (let x = -222; x < -208; x += 0.4) {
    const from = arrival(x)
    for (let press = from + 25.31; press < from + 29; press += 0.46) {
      const ends = [-ROUNDING, 0, ROUNDING].map((rounding) => shot(x, press * STEP, rounding))
      const jump = Math.max(...ends) - Math.min(...ends)
      assert.ok(jump < 1e-7, `ball from ${x.toFixed(1)}, press in step ${press.toFixed(2)}: ${jump} mm`)
      shots++
    }
  }
  assert.ok(shots > 200)
})
