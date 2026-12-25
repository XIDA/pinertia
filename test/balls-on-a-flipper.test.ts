// Two balls that touch lie on a flipper and on the floor. Impacts and joint solves take turns in such a press, and both must follow the flipper the same way, or the shot depends on the moment of the press.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Motion, World } from '../src/index.ts'
import { floor, open, R, solid, state, STEP, wall } from './support.ts'

/** Moments in one step. No whole number of motor ticks. */
const MOMENTS = 41
/** So much of the speed may be wrong. The most is 0.46%. When a joint solve gives a ball speed for a hop that the flipper has paid, it is 1.6 to 2.6%. */
const SPEED = 0.008

/** Place of the inner ball on the flipper (mm), and the right speeds of both. The answers come from the same solver with 16 times shorter motor ticks. */
const SHOTS: [along: number, inner: number, outer: number][] = [
  [16, 3.5653, 6.9135],
  [18, 3.8125, 6.7491],
  [19, 3.9366, 6.6464],
]

function press(along: number, moment: number): World {
  const [turn, off] = [(-25 * Math.PI) / 180, 9 + R]
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const motion: Motion = { is: 'hinge', at: [0, 0, 0], stops: [-25, 25], tipSpeed: { up: 8 }, tipMass: 16 }
  const bat = solid('bat', wall([[0, 0], [70, 0]], 9, 0, 40), { motion, bounce: 0.5, grip: 0.2 }) // prettier-ignore
  const physics = open([bat, { ...floor(), bounce: 0.2, grip: 0.2 }], [0, -1.11, -9.74], 2)
  for (const way of [along, along + 2 * R]) physics.add(state([way * cos - off * sin, way * sin + off * cos, R]))
  physics.power('bat', true, moment)
  for (let k = 0; k < 24; k++) physics.step()
  return physics
}

for (const [along, ...right] of SHOTS)
  test(`a press shoots two balls that touch the same way at any moment: the inner one at ${along} mm`, () => {
    for (let i = 0; i < MOMENTS; i++)
      press(along, (i / MOMENTS) * STEP).balls.forEach(({ vx, vy }, ball) => {
        const speed = Math.hypot(vx, vy)
        const say = `ball ${ball}, pressed at ${i}/${MOMENTS} of a step: ${speed.toFixed(4)} and not ${right[ball]} m/s`
        assert.ok(Math.abs(speed / right[ball]! - 1) < SPEED, say)
      })
  })
