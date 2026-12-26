// What a ball is in when the game puts it into something, or a crowd leaves it there: all of it is found, in the order of the parts, and no part that is far away is asked.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Motion, World, XY } from '../src/index.ts'
import { stops } from '../src/solver/ask-game.ts'
import { findOverlaps, listContacts, ROUNDING } from '../src/solver/contacts.ts'
import { gapNow } from '../src/solver/moving.ts'
import { surface } from '../src/solver/shapes.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { ballsOf, make, solverOf } from './crowd-scenes.ts'
import { box, pushed } from './pushed-shapes.ts'
import { dice, solid, wall } from './support.ts'

const WIDE = 300

/** Walls and solids that move, all over each other, and beside them one that balls push, with its fence. Some are gone again, and others have their places. */
function heap(seed: number): World {
  const d = dice(seed)
  const world = make(true)
  world.gravity = [0, 0, 0]
  const at = (): XY => [d.between(0, WIDE), d.between(0, WIDE)]
  const near = ([x, y]: XY): XY => [x + d.between(-60, 60), y + d.between(-60, 60)]
  const add = (id: string): void => {
    const from = at()
    const low = d.between(-60, 20)
    const middle = [...from, 0] as const
    const motion = d.pick<Motion | undefined>([
      undefined,
      undefined,
      { is: 'turn', at: middle },
      { is: 'hinge', at: middle, stops: [-40, 40], tipMass: 1, hang: 0 },
    ])
    world.put(solid(id, wall([from, near(from), near(from)], d.between(1, 12), low, low + d.between(5, 60)), motion ? { motion } : {})) // prettier-ignore
  }
  for (let i = 0; i < 24; i++) add(`first ${i}`)
  for (let i = 0; i < 24; i += 3) world.remove(`first ${i}`)
  for (let i = 0; i < 12; i++) add(`second ${i}`)
  const within: XY[] = [[WIDE + 70, 0], [WIDE + 170, 0], [WIDE + 170, WIDE], [WIDE + 70, WIDE]] // prettier-ignore
  world.put(pushed('crate', [WIDE + 120, 100], box(-20, -20, 20, 20), { r: 2, within }))
  for (const { id, motion } of world.solids) if (motion?.is === 'turn') world.aim(id, d.between(-15, 15))
  world.add({ at: [-500, 0, 0] })
  for (let step = 0; step < 10; step++) world.step()
  return world
}

/** The judge asks each part of the world. */
function allPartsAt(world: SolverWorld, id: number): number[] {
  const ball = world.balls[id]!
  return world.parts.flatMap((part, i) => {
    if (!stops(ball, part)) return []
    return gapNow(world, part, ball.x, ball.y, ball.z, ball.radius) < -ROUNDING && surface.onPart ? [i] : []
  })
}

test('a ball that is put anywhere finds each part that it is in, in their order', () => {
  let [deep, mixed] = [0, 0]
  for (let seed = 0; seed < 60; seed++) {
    const world = heap(seed)
    const solver = solverOf(world)
    const ball = solver.balls[0]!
    const d = dice(1000 + seed)
    for (let i = 0; i < 60; i++) {
      // Like after a load or a jump: what the ball listed before is from another place, or still good for a small way.
      const isSmall = i % 3 > 0
      ball.radius = isSmall ? ball.radius : d.between(2, 30) / 1000
      ball.x = isSmall ? ball.x + d.between(-10, 10) / 1000 : d.between(-20, WIDE + 180) / 1000
      ball.y = isSmall ? ball.y + d.between(-10, 10) / 1000 : d.between(-20, WIDE + 20) / 1000
      ball.z = d.between(-60, 60) / 1000
      listContacts(solver, [])
      const wanted = allPartsAt(solver, 0)
      assert.equal(findOverlaps(solver, 0), wanted.length > 0)
      const found = solver.contacts.map(({ part }) => part)
      assert.deepEqual(found, wanted, `seed ${seed}, place ${i}`)
      const kinds = new Set(wanted.map((part) => solver.parts[part]!.mover >= 0))
      if (wanted.length > 0) deep++
      if (kinds.size === 2) mixed++
    }
  }
  assert.ok(deep > 1000 && mixed > 200, `${deep} times in something, ${mixed} times in both kinds`)
})

test('balls at rest that a crowd has left in each other ask no wall that is far away', () => {
  const world = make(true)
  world.gravity = [0, 0, 0]
  for (let i = 0; i < 100; i++) world.put(solid(`far ${i}`, wall([[1000 + 10 * i, 0], [1000 + 10 * i, 50]], 2, -20, 20))) // prettier-ignore
  // Nothing has room in this row, so all stay a little in each other, as uneven balls do that were shot into a corner.
  world.put(solid('ends', [wall([[-5, -20], [-5, 20]]), wall([[27 * 8 + 5, -20], [27 * 8 + 5, 20]])])) // prettier-ignore
  for (let i = 0; i < 8; i++) world.add({ at: [13.5 + 27 * i, 0, 20], radius: 13.49 })
  world.step()
  for (const ball of ballsOf(world)) Object.assign(ball, { leftDeep: true, radius: 0.01351 })
  let asked = 0
  for (const part of solverOf(world).parts) {
    if (part.minX < 0.5) continue
    const { role } = part
    Object.defineProperty(part, 'role', { get: () => (asked++, role) })
    const { mover } = part
    Object.defineProperty(part, 'mover', { get: () => (asked++, mover) })
  }
  for (let step = 0; step < 100; step++) world.step()
  assert.equal(ballsOf(world).filter(({ leftDeep }) => leftDeep).length, 8)
  assert.equal(asked, 0)
})
