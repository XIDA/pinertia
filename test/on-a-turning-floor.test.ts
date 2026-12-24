// A ball on a floor that turns rolls on, however fast it is and how many there are. The contacts of a step do not grow with its way.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { World, Shape, Solid, XY } from '../src/index.ts'
import { RunningWorld } from '../src/world/running-world.ts'
import { LEVEL, round } from './pushed-shapes.ts'
import { ballOf, open, R, solid, state, wall } from './support.ts'

const TOP = 10
const RADIUS = 400

/** All contacts that the solver has worked on since the table is open. */
function contactsOf(physics: World): number {
  if (!(physics instanceof RunningWorld)) throw new Error('This is no world of this engine.')
  return physics['solver'].events
}

/** Things with a level top, on which a ball can roll. */
const FLOORS: Record<string, Shape | readonly Shape[]> = {
  'a disc': { is: 'floor', z: TOP, outline: round(24, RADIUS) },
  'a row of bars': Array.from({ length: 41 }, (_, i): Shape => {
    const y = 10 * i - 200
    const ends: XY[] = [[-RADIUS, y], [RADIUS, y]] // prettier-ignore
    return wall(ends, 6, 0, TOP)
  }),
  'thick rings': Array.from({ length: 36 }, (_, i): Shape => ({ is: 'arc', at: [0, 0], radius: 10 * i + 15, start: 0, sweep: 360, thick: 12, bottom: 0, top: TOP })), // prettier-ignore
}

for (const [name, shapes] of Object.entries(FLOORS)) {
  test(`balls roll on over ${name} that turns, from 0.1 to 20 m/s`, () => {
    for (const speed of [0.1, 1, 3, 12, 20])
      for (const balls of [1, 3, 10])
        for (const turn of [0.2, -1.5]) {
          const what = `${balls} with ${speed} m/s, ${turn} degrees a step`
          const floor: Solid = solid('floor', shapes, { motion: { is: 'turn', at: [0, 0, 0] } })
          const physics = open([floor], LEVEL, 10)
          for (let i = 0; i < balls; i++) {
            const y = 20 + (i - (balls - 1) / 2) * 30
            physics.add(state([-300, y, TOP + R], [speed, 0, 0]))
          }
          for (let step = 0; step < 8; step++) {
            physics.aim('floor', physics.moved('floor') + turn)
            const before = contactsOf(physics)
            physics.step()
            assert.equal(physics.strained, null, `${what}, step ${step}: too many contacts`)
            const contacts = contactsOf(physics) - before
            assert.ok(contacts <= 4 * balls, `${what}, step ${step}: ${contacts} contacts`)
          }
          for (const { vx, vy, z } of physics.balls) {
            // The floor takes a slow ball along.
            if (speed >= 3) assert.ok(Math.hypot(vx, vy) > speed * 0.9, `${what}: ${Math.hypot(vx, vy)} m/s are left`)
            assert.ok(z > TOP + R - 0.0105, `${what}: ${TOP + R - z} mm deep`)
          }
          physics.free()
        }
  })
}

test('a ball that lands on a turning disc still hits it', () => {
  const disc = solid('disc', FLOORS['a disc']!, { motion: { is: 'turn', at: [0, 0, 0] }, bounce: 0.5 })
  for (const speed of [0, 3, 20]) {
    const physics = open([disc], LEVEL, 1)
    physics.add(state([-200, 20, TOP + R + 5], [speed, 0, -2]))
    physics.aim('disc', 1)
    physics.step()
    assert.equal(physics.hits.length, 1, `with ${speed} m/s`)
    assert.ok(Math.abs(ballOf(physics).vz - 1) < 0.05, `it leaves with ${ballOf(physics).vz} m/s`)
    physics.free()
  }
})
