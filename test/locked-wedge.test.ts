// A ball falls into a wedge so narrow that friction locks it there, and others come down on it. They roll on to the next wall. None hangs on the locked ball.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Shape, Solid } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { rememberContact } from '../src/solver/contacts.ts'
import { groupOf } from '../src/solver/groups.ts'
import { holdBall } from '../src/solver/hold.ts'
import type { Contact, SolverWorld } from '../src/solver/world.ts'
import { open, R, run, solid, STEP, wall } from './support.ts'

const GRIPS = [0.2, 0.8]
/** Half the width of each wall, in mm. The left one stands upright, and its side is at x = HALF. */
const HALF = 4
/** A ball that rests is nearer to a wall than this, in mm. */
const NEAR = 0.1

/**
 * The first ball falls into the wedge between the left wall and what stands across from it, and is locked there. The others come after it, each so many mm
 * further to the right than the left wall lets it. Tells what is wrong after two seconds.
 */
function fall(
  across: Shape,
  left: number,
  right: number,
  start: number,
  places: readonly number[],
  more: Partial<Solid> = {},
): string | undefined {
  const world = open([], [0, -9.81, 0], 3)
  world.ballBounce = 0
  world.put(solid('left', wall([[0, 200], [0, -100]], HALF, -40, 40), { bounce: 0, grip: left })) // prettier-ignore
  world.put(solid('across', across, { bounce: 0, grip: right, ...more }))
  for (const [k, place] of [1, ...places].entries())
    world.add({ at: [HALF + R + place, 60 + 45 * k, 0], velocity: [0, -start, 0] })
  run(world, 2 / STEP)
  const solver = (world as RunningWorld)['solver']
  const before = solver.holds
  run(world, 0.25 / STEP)
  if (solver.holds > before) return `held ${solver.holds - before} times in a quarter of a second`
  // Three balls can hold each other as an arch, by the friction between them.
  if (places.length > 1) return undefined
  const { x, y } = world.balls[1]!
  const room = world.room([x, y, 0], R)
  return room > NEAR ? `the second ball hangs ${room.toFixed(1)} mm away from each wall` : undefined
}

/** A wall that leans away from the left one by so many degrees. The wedge is as wide as a ball at y = 0, or `by` mm less. */
function leaning(degrees: number, by = 0): Shape {
  const tilt = Math.tan((degrees * Math.PI) / 180)
  const x = 2 * R + 2 * HALF - by
  return wall([[x - 100 * tilt, -100], [x + 200 * tilt, 200]], HALF, -40, 40) // prettier-ignore
}

for (const places of [[0.5], [4], [13], [3, 5]])
  test(`${places.length > 1 ? 'two balls roll' : 'a ball rolls'} off another one that friction locks between two walls, at ${places.join(' and ')} mm`, () => {
    const faults: string[] = []
    for (let degrees = 8; degrees <= 20; degrees += 2)
      for (const left of GRIPS)
        for (const right of GRIPS)
          for (const start of [0, 2]) {
            const fault = fall(leaning(degrees), left, right, start, places)
            if (fault) faults.push(`${degrees} degrees, grips ${left} and ${right}, ${start} m/s: ${fault}`)
          }
    assert.deepEqual(faults, [])
  })

for (const place of [0.5, 13])
  test(`a ball rolls off another one that friction locks between a wall and an arc, at ${place} mm`, () => {
    const faults: string[] = []
    for (const radius of [45, 60, 75, 90])
      // So many mm less than a ball fits between the two.
      for (const less of [1, 2, 3])
        for (const left of GRIPS)
          for (const start of [0, 2]) {
            const at = [HALF + 2 * R - less + HALF + radius, 0] as const
            const arc: Shape = { is: 'arc', at, radius, start: 90, sweep: 120, thick: 2 * HALF, bottom: -40, top: 40 }
            const fault = fall(arc, left, 0.2, start, [place])
            if (fault) faults.push(`arc of ${radius}, ${less} mm less, grip ${left}, ${start} m/s: ${fault}`)
          }
    assert.deepEqual(faults, [])
  })

test('a ball rolls off another one that friction locks beside a part that can move, but rests', () => {
  const faults: string[] = []
  for (let degrees = 8; degrees <= 20; degrees += 2)
    for (const left of GRIPS)
      for (const right of GRIPS)
        for (const place of [0.5, 13]) {
          const fault = fall(leaning(degrees), left, right, 0, [place], { motion: { is: 'slide', along: [1, 0, 0] } })
          if (fault) faults.push(`${degrees} degrees, grips ${left} and ${right}, at ${place} mm: ${fault}`)
        }
  assert.deepEqual(faults, [])
})

/** Three balls on a floor and on each other: `jam` and `beside` lie, `leans` only touches `jam`. */
function jammed(jam: number, beside: number, leans: number): SolverWorld {
  const world = open([], [0, -9.81, 0], 3)
  world.put(solid('floor', wall([[-200, 0], [200, 0]], HALF, -40, 40))) // prettier-ignore
  const places = { [jam]: [0, R], [beside]: [2 * R, R], [leans]: [-2 * R * Math.sin(0.5), R + 2 * R * Math.cos(0.5)] }
  for (const id of [0, 1, 2]) world.add({ at: [places[id]![0]!, HALF + places[id]![1]!, 0] })
  world.step()
  const { solver } = world as unknown as { solver: SolverWorld }
  holdBall(solver, jam)
  return solver
}

test('a jammed ball is held with what lies beside it, but without one that only leans on it', () => {
  assert.deepEqual(jammed(0, 1, 2).balls.map(({ held }) => held), [true, true, false]) // prettier-ignore
})

test('the contact of a held ball belongs to the one that can move, once, in any order', () => {
  for (const [jam, leans] of [
    [0, 2],
    [2, 0],
  ] as const) {
    // prettier-ignore
    const solver = jammed(jam, 1, leans)
    const both = (): Contact[] =>
      solver.contacts.filter(({ ball, other }) => Math.min(ball, other) === 0 && Math.max(ball, other) === 2)
    assert.deepEqual(both().map(({ ball, other }) => [ball, other]), [[leans, jam]]) // prettier-ignore
    // Else nothing carries it in the joint solve, and it hits the held one again and again.
    assert.ok(groupOf(solver, leans).includes(both()[0]!))
    assert.ok(both()[0]!.ny > 0, 'it points to the one that can move')
    for (const [ball, other] of [[jam, leans], [leans, jam]] as const) assert.equal(rememberContact(solver, ball, -1, other), both()[0]) // prettier-ignore
  }
})

test('a ball that a changed wall left deep in a wedge comes out, also below another ball', () => {
  const faults: string[] = []
  for (const degrees of [28, 30, 32, 34, 36])
    for (const deep of [0.3, 0.6, 0.9]) {
      const table = (by: number): RunningWorld => {
        const walls = [solid('left', wall([[0, 200], [0, -100]], HALF, -40, 40), { bounce: 0, grip: 0.2 }), solid('across', leaning(degrees, by), { bounce: 0, grip: 0.8 })] // prettier-ignore
        const world = open(walls, [0, -9.81, 0], 2)
        world.ballBounce = 0
        return world as RunningWorld
      }
      const before = table(0)
      for (const [k, place] of [1, 3].entries()) before.add({ at: [HALF + R + place, 40 + 45 * k, 0] })
      run(before, 3 / STEP)
      const after = table(deep)
      after.load(before.save(), { solidsMayDiffer: true })
      run(after, 4 / STEP)
      const { x, y } = after.balls[0]!
      const room = after.room([x, y, 0], R)
      if (room < -0.012) faults.push(`${degrees} degrees, ${deep} mm: it is still ${-room.toFixed(3)} mm deep`)
    }
  assert.deepEqual(faults, [])
})
