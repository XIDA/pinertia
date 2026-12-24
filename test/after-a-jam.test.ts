// When a jam with a flipper ends, its balls are let go and not shot. The scenes were found by random search and then made small.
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
  solid('bar', wall([[4 - half, 0], [half - 4, 0]].map(([x]): XY => [x!, y]), 4), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore

/** Moves the bar down with this speed, and tells how fast a ball got. */
function fastestUnder(physics: World, speed: number, start: number, lowest: number, steps: number): number {
  let fastest = 0
  for (let i = 0; i < steps; i++) {
    physics.aim('bar', Math.max(lowest - start, physics.moved('bar') - speed * STEP * 1000))
    physics.step()
    for (const { vx, vy, vz } of physics.balls) fastest = Math.max(fastest, Math.hypot(vx, vy, vz))
  }
  return fastest
}

test('two balls that a bar pressed against a resting flipper are let go, and not shot', () => {
  const physics = open([floor(), lane(45, -60), flipper('bat', -36, 10, 1), bar(45, 80)], LEVEL, 2)
  physics.add(state([31, 45, R]))
  physics.add(state([-8, 45, R]))
  const fastest = fastestUnder(physics, 0.3, 80, 30, 200)
  assert.ok(fastest < mostFrom(0.3), `${fastest} m/s`)
})

test('a flipper keeps no push of a jam when the gate goes back', () => {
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
