// Nothing holds a ball that has lost its reason: not the place where a solid was, and not a gate that it has left.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Shape, Solid, XYZ } from '../src/index.ts'
import { ballOf, floor, open, R, SLOPE, solid, state, STEP, wall } from './support.ts'

type Arc = Extract<Shape, { is: 'arc' }>
const arc = (radius: number, r: number, more: Partial<Arc> = {}): Arc => ({ is: 'arc', at: [0, 0], radius, thick: 2 * r, start: 0, sweep: 360, bottom: 0, top: 40, ...more }) // prettier-ignore
const DOWN: XYZ = [0, 0, -9.81]
const run = (physics: World, seconds: number, each?: () => void): void => {
  for (let k = 0; k < seconds / STEP; k++) {
    each?.()
    physics.step()
  }
}
const outline = [[-30, -30], [30, -30], [30, 30], [-30, 30]] as const // prettier-ignore

/** Each one carries a resting ball. `at` is where the ball starts, just above it. */
const CARRIERS: Record<string, { shapes: Shape | Shape[]; gravity: XYZ; at: XYZ }> = {
  'top of a target': { shapes: wall([[-20, 0], [20, 0]], 16, 0, 40), gravity: DOWN, at: [0, 0, 40 + R + 0.5] }, // prettier-ignore
  'side of a target on a sloped table': { shapes: wall([[-20, 0], [20, 0]], 3, 0, 40), gravity: SLOPE, at: [0, 3 + R + 0.5, R + 0.01] }, // prettier-ignore
  'floor in the air': { shapes: { is: 'floor', z: 40, outline }, gravity: DOWN, at: [0, 0, 40 + R + 0.5] },
  'rim of a hole': { shapes: arc(11, 1, { bottom: 30, top: 40 }), gravity: DOWN, at: [0, 0, 40 + R] },
  'hollow of an arc': { shapes: arc(40, 3, { start: 200, sweep: 140, bottom: 0, top: 40 }), gravity: SLOPE, at: [0, -20, R + 0.01] },
  'a road': { shapes: { is: 'road', path: [[0, -60, 40], [0, 60, 40]], width: 40, side: 10 }, gravity: DOWN, at: [0, 0, 40 + R + 0.5] }, // prettier-ignore
  'two posts': { shapes: [wall([[-9, 0]], 3, 0, 40), wall([[9, 0]], 3, 0, 40)], gravity: SLOPE, at: [0, 16, R + 0.01] },
}

/** Every way to take a solid away from under a ball. */
const WAYS: Record<string, (physics: World) => void> = {
  'switched off': (physics) => assert.equal(physics.switch('it', false), true),
  removed: (physics) => physics.remove('it'),
  'sinks slowly': (physics) => run(physics, 1.5, () => physics.aim('it', physics.moved('it') - 0.3)),
  'sinks fast': (physics) => run(physics, 0.1, () => physics.aim('it', physics.moved('it') - 5)),
}

test('a resting ball falls or rolls on when the solid under it goes away', () => {
  for (const [place, { shapes, gravity, at }] of Object.entries(CARRIERS))
    for (const [way, takeAway] of Object.entries(WAYS)) {
      const motion = { is: 'slide', along: [0, 0, 1] } as const
      const physics = open([floor(-500, -3000, 500, 500), solid('it', shapes, { motion, bounce: 0.2 })], gravity)
      physics.add(state(at))
      run(physics, 6)
      const { x, y, z, vx, vy, vz } = ballOf(physics)
      const name = `${place}, ${way}`
      assert.ok(Math.hypot(vx, vy, vz) < 0.01, `${name}: the ball never came to rest`)
      assert.ok(physics.touching(ballOf(physics).id).includes('it'), `${name}: it rests on something else`)
      takeAway(physics)
      run(physics, 0.5)
      const now = ballOf(physics)
      const fell = z - now.z
      const rolled = y - now.y
      const isFree = gravity === DOWN ? Math.abs(now.z - R) < 0.1 || fell > 20 : rolled > 50
      assert.ok(
        isFree,
        `${name}: after 0.5 s it is ${fell.toFixed(2)} mm lower and rolled ${rolled.toFixed(2)} mm, from ${[x, y, z].map(Math.round)}`,
      )
      physics.free()
    }
})

/** Each gate lets a ball pass that goes up (+y) at x = 0. Coming back, the ball must bounce. */
const GATES: Record<string, Shape | Shape[]> = {
  'a wall': wall([[-60, 0], [60, 0]], 2), // prettier-ignore
  'a wall of three pieces': wall([[-60, 0], [-10, 0], [10, 0], [60, 0]], 2), // prettier-ignore
  'three solids in one': [wall([[-60, 0], [-10, 0]], 2), wall([[-10, 0], [10, 0]], 2), wall([[10, 0], [60, 0]], 2)], // prettier-ignore
  'an arc, bent up': arc(100, 2, { at: [0, -100], start: 45, sweep: 90 }),
  'an arc, bent down': arc(100, 2, { at: [0, 100], start: 225, sweep: 90 }),
  'a flat arc': arc(600, 2, { at: [0, -600], start: 85, sweep: 10 }),
  'a small ring that it goes into': arc(40, 2, { at: [0, 40] }),
  'a large ring that it goes into': arc(150, 2, { at: [0, 150] }),
  'a ring that it leaves': arc(150, 2, { at: [0, -150] }),
  'a thick arc': arc(100, 12, { at: [0, -100], start: 45, sweep: 90 }),
}

test('a gate forgets a ball that has passed, and stops it on its way back', () => {
  const open1 = (shapes: Shape | Shape[], more: Partial<Solid>): World =>
    open([floor(), solid('gate', shapes, { bounce: 0.5, grip: 0, ...more })])
  for (const [name, shapes] of Object.entries(GATES))
    for (const speed of [0.3, 2, 8])
      for (const back of [0.3, 2, 8])
        for (const turnAt of [R + 14, R + 25, 200]) {
          if (turnAt === 200 && name.startsWith('a small')) continue

          const physics = open1(shapes, { decide: ({ away }) => (away[1] < 0 ? 'pass' : 'bounce') })
          const id = physics.add(state([0, -R - 20, R + 0.001], [0, speed, 0]))
          for (let k = 0; k < 2000 && ballOf(physics).y < turnAt; k++) physics.step()
          const label = `${name}, in with ${speed}, back with ${back} m/s from ${turnAt.toFixed(0)} mm`
          assert.ok(ballOf(physics).y >= turnAt, `${label}: it did not get in`)
          physics.push(id, [0, -back - ballOf(physics).vy, 0])
          let bounced = false
          for (let k = 0; k < 800 && !bounced; k++) {
            physics.step()
            bounced = physics.hits.some(({ solid: by, passed, away }) => by === 'gate' && !passed && away[1] > 0)
            assert.ok(bounced || ballOf(physics).y > -R, `${label}: it went back through the gate`)
          }
          assert.ok(bounced, `${label}: it never met the gate again`)
          physics.free()
        }
})
