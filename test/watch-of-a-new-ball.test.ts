// The solver watches if a ball only goes to and fro in one place, see src/solver/swing.ts. Where the ball is, and what was in its place before,
// may change nothing: the same game somewhere else plays the same.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, XYZ } from '../src/index.ts'
import { open, solid, state, STILL, wall } from './support.ts'

const RADIUS = 1
const STEPS = 400
/** Never a hit at the very end of a step: rounding would decide in which step it counts. */
const SPEED = 0.0973

/** A ball between two walls, with half a millimeter of room on each side. It is slow enough to be calmed. */
function room([x, y, z]: XYZ, maxBalls = 1): World {
  const walls = [-2, 2].map((side) => wall([[x + side, y - 50], [x + side, y + 50]], 0.5, z - 20, z + 20)) // prettier-ignore
  return open([solid('walls', walls, { bounce: 1, grip: 0 })], STILL, maxBalls)
}

const flying = (at: XYZ) => state(at, [SPEED, 0, 0])
const start = (at: XYZ) => ({ ...flying(at), radius: RADIUS })

function speeds(world: World, ball: number): number[] {
  return Array.from({ length: STEPS }, () => {
    world.step()
    return world.ball(ball)!.vx
  })
}

function newBall(at: XYZ): number[] {
  const world = room(at)
  return speeds(world, world.add(start(at)))
}

const PLACES: readonly XYZ[] = [[0, 0, 100], [0, 0, 1000], [1024, 0, 0], [0, -1024, 0], [1, 1, 1]] // prettier-ignore
const right = newBall([0, 0, 0])

test('a new ball plays the same at each place', () => {
  assert.ok(
    right.some((speed, i) => i > 0 && Math.abs(speed) < Math.abs(right[0]!) / 2),
    'it is calmed',
  )
  for (const at of PLACES) assert.deepEqual(newBall(at), right, `at ${at}`)
})

test('a ball that is put somewhere else plays like a new one there', () => {
  for (const far of [0.3, 1.5, 30, 1000])
    for (const at of [[0, 0, 0], ...PLACES] as const)
      for (const before of [1, 50, 200]) {
        const world = room(at)
        const [x, y, z] = at
        const ball = world.add(start([x, y - far, z]))
        for (let i = 0; i < before; i++) world.step()
        world.place(ball, flying(at))
        assert.deepEqual(speeds(world, ball), right, `${far} mm away from ${at}, after ${before} steps`)
      }
})

test('a new ball in the place of one that was taken away plays the same', () => {
  for (const at of [[0, 0, 0], ...PLACES] as const) {
    const world = room(at, 2)
    const old = world.add(start(at))
    for (let i = 0; i < 200; i++) world.step()
    world.remove(old)
    world.step()
    assert.deepEqual(speeds(world, world.add(start(at))), right, `at ${at}`)
  }
})

test('a ball that only gets another speed, at its own place, is still watched', () => {
  // A game may do this in each step. The ball must come to rest as without it.
  const world = room([0, 0, 0])
  const ball = world.add(start([0, 0, 0]))
  let speed = 0
  for (let i = 0; i < STEPS; i++) {
    const { x, y, z, vx, vy, vz } = world.ball(ball)!
    world.place(ball, { at: [x, y, z], velocity: [vx, vy, vz] })
    world.step()
    speed = Math.abs(world.ball(ball)!.vx)
  }
  assert.ok(speed < 0.01, `it still moves with ${speed} m/s`)
})
