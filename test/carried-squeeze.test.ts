// Carried solids that squeeze balls: scenes that must stay calm. Each one was found by random search and then made small.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { World, XY } from '../src/index.ts'
import { flipper, floor, open, R, solid, state, STEP, wall } from './support.ts'

const LEVEL = [0, 0, -9.81] as const
const BOUNCE = 0.5
/** Twice the speed of the bar, and what one ball alone gets between this bar and a wall. */
const mostFrom = (speed: number): number => 2 * speed + speed / (1 - BOUNCE)
const lane = (half: number, bottom: number) =>
  solid('room', wall([[-half - 5, bottom], [half + 5, bottom], [half + 5, 400], [-half - 5, 400], [-half - 5, bottom]], 5, 0, 60)) // prettier-ignore
const bar = (half: number, y: number) =>
  solid('bar', wall([[4 - half, 0], [half - 4, 0]].map(([x]): XY => [x!, y]), 4), { motion: { is: 'carried', at: [0, y, 0] } }) // prettier-ignore

/** Leads the bar down with this speed, and tells how fast a ball got. */
function fastestUnder(physics: World, speed: number, lowest: number, steps: number): number {
  let fastest = 0
  for (let i = 0; i < steps; i++) {
    const { at } = physics.where('bar')
    physics.carry('bar', { at: [0, Math.max(lowest, at[1] - speed * STEP * 1000)], angle: 0 })
    physics.step()
    for (const { vx, vy, vz } of physics.balls) fastest = Math.max(fastest, Math.hypot(vx, vy, vz))
  }
  return fastest
}

test('two balls that a carried bar pressed against a resting flipper are let go, and not shot', () => {
  const physics = open([floor(), lane(45, -60), flipper('bat', -36, 10, 1), bar(45, 80)], LEVEL, 2)
  physics.add(state([31, 45, R]))
  physics.add(state([-8, 45, R]))
  const fastest = fastestUnder(physics, 0.3, 30, 200)
  assert.ok(fastest < mostFrom(0.3), `${fastest} m/s`)
})

test('also without any carried solid: a flipper keeps no push of a jam when the gate goes back', () => {
  const gate = solid('gate', wall([[-41, 220], [41, 220]], 4), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
  const physics = open([floor(), lane(45, -60), flipper('bat', -36, 10, 1), gate], LEVEL, 2)
  physics.add(state([-6, 37.3, R]))
  physics.add(state([-29.7, 55.3, R]))
  let jammed = 0
  let fastest = 0
  for (let i = 0; i < 400; i++) {
    const way = jammed < 60 ? -0.3 : 0.3
    physics.aim('gate', Math.min(0, physics.moved('gate') + way * STEP * 1000))
    physics.step()
    if (physics.blocked('gate')) jammed++
    for (const { vx, vy, vz } of physics.balls) fastest = Math.max(fastest, Math.hypot(vx, vy, vz))
  }
  assert.ok(jammed >= 60, `it jammed for ${jammed} steps only`)
  assert.ok(fastest < mostFrom(0.3), `${fastest} m/s`)
})

/** Balls in a column, each second one a little to the side, so that the bar pushes them like a wedge. */
for (const [balls, half, aside, speed] of [
  [3, 22, 3, 0.3],
  [4, 24, 1, 1],
  [4, 24, 1, 3],
] as const) {
  test(`${balls} balls in a column, each second one ${aside} mm to the side, and a bar with ${speed} m/s`, () => {
    const top = 2 * balls * R + balls + 20
    const physics = open([floor(), lane(half, -5), bar(half, top)], LEVEL, balls)
    for (let i = 0; i < balls; i++) physics.add(state([i % 2 ? aside : 0, (2 * i + 1) * R + 0.5 * (i + 1), R]))
    const fastest = fastestUnder(physics, speed, 5, Math.ceil(top / (speed * STEP * 1000)))
    assert.ok(fastest < mostFrom(speed), `${fastest} m/s`)
  })
}

/** One ball, and a bar that is not quite parallel to the wall: it squeezes the ball out sideways with its speed / sin(tilt). */
for (const [tilt, speed] of [
  [2, 0.3],
  [2, 3],
] as const) {
  test(`one ball between a wall and a smooth bar that leans by ${tilt} degrees and comes with ${speed} m/s`, () => {
    const [dx, dy, y] = [60 * Math.cos((tilt * Math.PI) / 180), 60 * Math.sin((tilt * Math.PI) / 180), 2 * R + 30]
    const smooth = solid('bar', wall([[-dx, y - dy], [dx, y + dy]], 4), { grip: 0, motion: { is: 'carried', at: [0, y, 0] } }) // prettier-ignore
    const physics = open([floor(), solid('wall', wall([[-400, -5], [400, -5]], 5, 0, 60)), smooth], LEVEL, 1) // prettier-ignore
    physics.add(state([0, R + 0.5, R]))
    const fastest = fastestUnder(physics, speed, 0, Math.ceil(y / (speed * STEP * 1000)))
    assert.ok(fastest < mostFrom(speed), `${fastest} m/s`)
  })
}

test('a carried solid can look at something that goes around it, over 180 degrees', () => {
  const physics = open([bar(25, 0)], LEVEL, 1)
  for (let i = 0; i < 400; i++) {
    // What atan2 gives: from -180 to 180. One degree more in each step, and never faster than 0.2 m/s.
    const angle = ((i + 180) % 360) - 180
    physics.carry('bar', { at: [0, 0], angle })
    physics.step()
  }
})

test('after `switch` off and `jump`, a carried solid has forgotten whom it squeezed', () => {
  const physics = open([floor(), lane(45, -5), bar(45, 40)], LEVEL, 1)
  physics.add(state([0, R + 0.5, R]))
  const press = (): boolean => {
    const { at } = physics.where('bar')
    physics.carry('bar', { at: [0, at[1] - 1], angle: 0 })
    physics.step()
    return physics.blocked('bar')
  }
  for (let blocked = 0; blocked < 50;) if (press()) blocked++
  physics.switch('bar', false)
  physics.jump('bar', { at: [0, 34], angle: 0 })
  assert.ok(physics.switch('bar', true))
  let blocked = 0
  while (physics.freed.length === 0) if (press()) blocked++
  assert.ok(blocked > 55, `it let the ball pass after ${blocked} steps`)
})
