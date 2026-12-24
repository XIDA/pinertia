// A player presses at any moment, so the same press must give the same shot, wherever in a step it comes and ends.
import assert from 'node:assert/strict'
import test from 'node:test'
import { ballOf, flipper, open, R, state, STEP } from './support.ts'

/** Moments in one step. No whole number of motor ticks, which are 1/16 of a step. */
const MOMENTS = 41
/** So much of the speed may be wrong, or so many m/s. No player feels less. */
const SPEED = 0.005
const LEAST = 0.01
/** The same for the direction, in degrees. */
const TURN = 0.3

/** Longer than the way of the flipper takes. */
const LONG = 1000

const PLAIN = {}
const RUBBER = { bounce: 0.8, grip: 0.8 }

type Shot = [tipWeight: number, along: number, hold: number, more: object, speed: number, angle: number]

/**
 * Weight of the flipper in balls, place of the ball on it (mm), length of the press (ms), and the right speed and direction.
 * The answers come from the same solver with 16 times shorter motor ticks. There the moment of the press changes less than 0.15%.
 */
const SHOTS: Shot[] = [
  [0.2, 25, 5, PLAIN, 0.6089, 72.397],
  [0.2, 25, LONG, PLAIN, 3.2192, 95.69],
  [0.2, 45, 5, PLAIN, 0.6238, 69.255],
  [0.2, 45, 5, RUBBER, 0.6238, 69.255],
  [0.2, 45, LONG, PLAIN, 3.5334, 92.2],
  [0.2, 45, LONG, RUBBER, 3.4995, 94.079],
  [0.2, 65, 5, PLAIN, 0.5427, 67.876],
  [0.2, 65, LONG, PLAIN, 2.9642, 79.239],
  [0.4, 25, 5, PLAIN, 0.7401, 72.715],
  [0.4, 25, LONG, PLAIN, 3.9534, 97.08],
  [0.4, 45, 5, PLAIN, 0.9025, 69.689],
  [0.4, 45, 5, RUBBER, 0.9025, 69.689],
  [0.4, 45, LONG, PLAIN, 4.6054, 93.363],
  [0.4, 45, LONG, RUBBER, 4.5735, 94.856],
  [0.4, 65, 5, PLAIN, 0.8797, 68.253],
  [0.4, 65, LONG, PLAIN, 3.6876, 79.251],
  [0.4, 25, 9, PLAIN, 1.7966, 83.561],
  [0.4, 45, 9, PLAIN, 1.6539, 72.831],
  [0.4, 65, 9, PLAIN, 1.5879, 70.437],
  [16, 25, 5, PLAIN, 0.9815, 73.936],
  [16, 25, LONG, PLAIN, 5.5067, 99.694],
  [16, 45, 5, PLAIN, 1.6224, 70.786],
  [16, 45, 5, RUBBER, 1.6224, 70.79],
  [16, 45, LONG, PLAIN, 8.1289, 97.522],
  [16, 45, LONG, RUBBER, 8.1254, 97.635],
  [16, 65, 5, PLAIN, 2.2675, 69.779],
  [16, 65, LONG, PLAIN, 5.7192, 79.008],
]

/** The ball lies on the resting flipper. Nothing pulls at it, so only the moment of the press differs. */
function shoot([tipWeight, along, hold, more]: Shot, press: number): { speed: number; angle: number } {
  const [turn, off] = [(-25 * Math.PI) / 180, 9 + R]
  const physics = open([{ ...flipper('bat', 0, 0, 1, { tipWeight }), ...more }])
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  physics.add(state([along * cos - off * sin, along * sin + off * cos, R + 5]))
  physics.power('bat', true, press)
  const end = press + hold / 1000
  for (let k = 0; k < 24; k++) {
    if (Math.floor(end / STEP) === k) physics.power('bat', false, end - k * STEP)
    physics.step()
  }
  const { vx, vy } = ballOf(physics)
  physics.free()
  return { speed: Math.hypot(vx, vy), angle: (Math.atan2(vy, vx) * 180) / Math.PI }
}

for (const shot of SHOTS) {
  const [tipWeight, along, hold, more, speed, angle] = shot
  const press = hold === LONG ? 'a full press' : `a tap of ${hold} ms`
  const kind = more === RUBBER ? ' with rubber' : ''
  test(`${press} gives the same shot at any moment: flipper of ${tipWeight} balls${kind}, ball at ${along} mm`, () => {
    for (let i = 0; i < MOMENTS; i++) {
      const got = shoot(shot, (i / MOMENTS) * STEP)
      const at = `pressed at ${i}/${MOMENTS} of a step: ${got.speed.toFixed(4)} m/s at ${got.angle.toFixed(2)} degrees`
      assert.ok(Math.abs(got.speed - speed) < Math.max(SPEED * speed, LEAST), `${at}, not ${speed} m/s`)
      assert.ok(Math.abs(got.angle - angle) < TURN, `${at}, not ${angle} degrees`)
    }
  })
}

/** Release after the press (ms), and the right speed and direction. The answers come from an exact motion of its own, in steps of 0.001 ms. */
const BOUNCED_OFF: [later: number, speed: number, angle: number][] = [
  [0, 1.2874, 170.9],
  [0.026, 1.2917, 170.77],
  [0.052, 1.2966, 170.61],
  [0.078, 1.3013, 170.48],
]

test('a ball that has just bounced off a flipper keeps its speed when the button is let go', () => {
  for (const [later, speed, angle] of BOUNCED_OFF) {
    const physics = open([
      { ...flipper('bat', 0, 0, -1, { tipSpeed: { up: 6, down: 2 }, tipWeight: 16 }), bounce: 0.5, grip: 0.8 },
    ])
    physics.add(state([-68.9270540906745, -7.314106621970314, R], [-1.165739293955235, -0.5435931601835271, 0]))
    const presses: [ms: number, on: boolean][] = [
      [7.474 + later, true],
      [13.224 + later, false],
    ]
    for (const [ms, on] of presses) physics.power('bat', on, ms / 1000)
    for (let k = 0; k < 26; k++) physics.step()
    const { vx, vy } = ballOf(physics)
    physics.free()
    const got = [Math.hypot(vx, vy), (Math.atan2(vy, vx) * 180) / Math.PI] as const
    const at = `${later} ms later: ${got[0].toFixed(4)} m/s at ${got[1].toFixed(2)} degrees`
    assert.ok(Math.abs(got[0] - speed) < SPEED * speed, `${at}, not ${speed} m/s`)
    assert.ok(Math.abs(got[1] - angle) < TURN, `${at}, not ${angle} degrees`)
  }
})
